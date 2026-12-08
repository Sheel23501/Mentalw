# TruCare (Institutions) — notes for Claude Code

Existing app being upgraded phase by phase. Do not rebuild working features. Follow the plan in `~/Downloads/TruCare_Phase_Plan/` (`WORKING_RULES.md`, `PHASE_*.md`, `PROGRESS_LOG.md`) and keep `NOTES.md` current.

## Stack
- Frontend: React 18, Vite 6, Tailwind 3 (dashboards still use inline styles), react-router 7, react-icons, recharts.
- Backend: `server.js` — Express 5 + Socket.IO 4 on port 4000. Serves `dist/` in production. WebRTC signalling, emotion/AI proxies, Twilio token routes. Every `/api` route and the socket handshake require a Firebase ID token (`server/auth.js`, `requireAuth`/`socketAuth`); clients send `Authorization: Bearer <idToken>` or socket `auth.token`; `req.user` has `uid`, `role`, `emailVerified`, `signInProvider`. Booking, cancel and reschedule go only through the server (`server/appointments.js`, `/api/appointments`, transaction + `slotLocks`, step 3.5); clients cannot create `scheduledChats`. Session reminders: `node-cron` job in `server.js` → `server/reminders.js` (24 h and 1 h, in-app `notifications` + SMTP email when `SMTP_HOST` is set), step 3.6. Rate limits via express-rate-limit; CORS from `ALLOWED_ORIGINS` plus localhost.
- Firebase 11: Auth (Google, phone OTP, email+password since 3.1), Firestore, Storage. Project `trucare-76365`. Config in `src/config/firebase.js`.
- AI: Gemini 2.5 Flash, server-side in `server/ai.js` behind `POST /api/ai/chat` and `/api/ai/analyze` (`GEMINI_API_KEY`). `src/services/gemini.js` is a thin client wrapper. Prompts, tips and the RAG dataset (`server/mentalHealthDataset.js`, `server/intents.json`) live on the server.
- Emotion detection: text only. `emotion_service/` (Python 3.11, FastAPI, RoBERTa go_emotions, port 8001, step 2.1) returns all 28 labels plus `risk` (low/medium/high), `keywords_hit`, `risk_reason`. Since step 2.3, `/api/emotion/text` in `server.js` proxies to it (`server/emotion.js`, `EMOTION_SERVICE_URL`, 5 s timeout, 60/min per user); the frontend calls it via `analyzeEmotion()` in `src/services/emotion.js`. Since step 2.4 every patient message is scored server-side (`server/scores.js`): counsellor-chat messages get `{emotion, emotionScore, risk, keywords_hit, riskReason, scoredAt}` (client sends `{chatId, messageId}` via `scoreChatMessage()`), AI-chat messages are scored inside `/api/ai/chat` (and, with a `chatId`, saved to `aiChats` since 4.6) and RoBERTa's risk (not Gemini's) decides the helpline reply, with Gemini only as fallback when the service is down. Scores (no text) go to `userProfiles/{uid}/emotionScores`; only the server writes them. Step 2.5 (`server/riskAlerts.js`): each score stores the rolling risk of the last 5 (high if any high, medium if 3+ medium); a high-risk message returns `crisis: true` (the client shows `CrisisBanner.jsx`, numbers from `src/config/helplines.js`) and the server writes `alerts/{id}` for the user's counsellor (chat partner, or doctor of the latest non-cancelled appointment; `doctorId: null` = admins only). Counsellors see open alerts on the doctor overview (`RiskAlerts.jsx`) and can only mark them contacted. Step 4.7: `POST /api/handoff` (`server/handoff.js`) backs the AI chat's "Talk to a person" panel (`HandoffPanel.jsx`, also opened on `crisis: true`): counsellor + earliest slot, and an alert (`source: 'handoff'`) joined to any open one from the last 30 min. Step 5.5: AI emotion/risk analysis needs the patient's consent — `AITherapistChat.jsx` asks before the first message and stores `aiAnalysisConsent` on `userProfiles/{uid}` (off switch in the Profile settings tab); when off the client sends `options.skipEmotionAnalysis` and the server runs no scoring or crisis detection for that message. Step 5.6: `server/account.js` behind `/api` — `GET /api/me/export` downloads the caller's data as JSON, `DELETE /api/me` deletes the caller's Firestore data (recursiveDelete of `userProfiles/{uid}` + `users/{uid}`, plus top-level docs by field/id) and the Auth user; both take the uid from the token (own data only), need admin APIs, surfaced in the Profile "Your data" card (`src/services/account.js`). Facial and vocal detection were removed in step 1.2. Institutions only, never the NGO app.

## Run
```bash
npm install
npm run dev        # Vite on http://localhost:5173, proxies /api -> :4000
npm run server     # node server.js on :4000 (Socket.IO + API)
npm run build      # production build to dist/
npm run lint       # eslint (baseline counts in NOTES.md)
npm run emulators  # Firebase Auth + Firestore + Storage emulators (project demo-trucare; needs firebase-tools + Java)
npm run make-admin -- <email>        # give a user role admin (needs service account or emulators)
npm run backfill-claims [-- --apply] # copy pre-1.6 profile roles into claims (dry run by default)
npm run backfill-orgs [-- --apply]   # give every profile an orgId field (needed by 5.2 rules)
npm run approve-counsellor -- --list | <email> [--pending]  # temporary counsellor approval (3.8; admin screen in 5.3)
npm run make-org -- --name "<name>" --domain <domain> [--id x --type college --seats 500 --plan basic] | --invite <orgId> | --list  # organisations (5.1)
npm run test:rules # Firestore rules tests on the emulator (tests/rules.test.js, node:test)
npm run test:unit  # pure unit tests (tests/*.unit.test.js), no emulator
# emotion service (venv outside iCloud-synced folders, see emotion_service/README.md)
cd emotion_service && ~/.venvs/trucare-emotion/bin/python app.py   # http://127.0.0.1:8001
```
Env vars go in `.env` / `.env.local` (git-ignored). Template: `.env.example` (step 0.3).

## Roles (step 1.6)
Role = Auth custom claim `role` (`patient` | `doctor` (+ `status: pending|approved`) | `admin` | `org_admin` (institution admin, step 5.4)), set only server-side (`server/roles.js`, `POST /api/auth/register`, `scripts/`). The client reads it via `src/services/roles.js` → `AuthContext` `userRole`. `userProfiles/{uid}.role` is a copy for queries; never use it for access. The role value for counsellors stays `doctor`. Since 5.1 the claims also carry `orgId` (`server/orgs.js`): set on register by invite code or email domain, copied to `userProfiles.orgId`, read by `AuthContext` as `orgId`/`org`; `req.user.orgId` on the server. Users with no match have no org. Counsellors are `pending` until approved (3.8); only `approvalStatus == 'approved'` counsellor profiles are readable by others, so doctor-list queries must filter on it. Step 5.3: a platform admin panel at `/admin` (`src/pages/AdminPanel.jsx`, `server/admin.js` behind `/api/admin/*`, `requireAdmin`) does approvals, user role/disable, bookings, review moderation and analytics; admins act across all orgs. Step 5.4: institution admins (`org_admin`) get `/org` (`src/pages/OrgAdminPanel.jsx`, `server/orgAdmin.js` behind `/api/org/*`, `requireOrgAdmin`) scoped to their own `orgId`: anonymised counts (no names/chat), own-org counsellor approval, and invite codes.

## Firestore rules (steps 1.7, 5.2)
`firestore.rules`, loaded by the emulator via `firebase.json`. Rules are not filters: every query must constrain to what the user may read (e.g. chat reports by `patientId` **and** `doctorId`). Step 5.2: organisations are walls — cross-user profile/availability/test-result reads require the reader's `orgId` claim to equal the target's server-written `orgId` field, so doctor/patient-list queries also filter `orgId == <own org>`; admins are exempt. Profiles need the `orgId` field to be visible to others (`npm run backfill-orgs`). Clients can't write `role`, `approvalStatus`, `roleUpdatedAt`. When adding a collection or query, add its rule and a test in `tests/rules.test.js`, then run `npm run test:rules`.

## Firestore collections in use
`userProfiles/{uid}` (+ `moods/{date}`, `emotionScores/{id}` server-only since 2.4, `journal/{id}` owner-only since 4.2, `safetyPlan/current` owner-only since 4.4, `aiChats/{chatId}/messages` server-written, owner-read since 4.6; shared items reach the counsellor via the client record), `scheduledChats`, `chats/{doctorId_patientId}/messages`, `chat_reports`, `alerts` (server-written, step 2.5), `mental_health_test_results`, `users/{uid}/testResults` (PHQ-9/GAD-7, owner-only, typed, 4.5), `users/{doctorId}/patients/{patientId}/notes/{sessionId}`, `counsellors/{doctorId}/availability/weekly` (3.3), `slotLocks/{doctorId}_{startMs}` (server-only, 3.5), `notifications` (server-written reminders, 3.6), `reviews/{appointmentId}` (server-written, 3.7; counsellor average in profile `rating`/`ratingCount`/`ratingSum`), `counsellorVerification/{doctorId}` (3.8, list of credential files in Storage `credentials/{uid}/`), `clientRecords/{doctorId}_{patientId}` (goals + shared safety plan, server-written, 3.9; record API `/api/clients/:patientId/record`, own clients only), `orgs/{orgId}` (+ `inviteCodes/{codeKey}`, server-written, members read the org only, 5.1; `firestore.indexes.json` holds the invite-code index). Never rename or move these; add fields and new collections instead.

## Rules
- **Never commit secrets.** No real keys in code, no `.env` files in git, no secrets in logs. Keys found in history must be rotated.
- **One plan step per commit**, message `step X.Y: short title`. Tick the box in the phase file and add a line to `PROGRESS_LOG.md` before committing.
- Do one step at a time, in order. Read the code a step touches before changing it. Verify the step's *Done when* yourself.
- Stop and ask before deleting outside a step's scope, changing the data model in a way that loses data, deploying, or anything needing a key or account. Blocked items go in `NOTES.md` under "Waiting on the team".
- Keep the existing UI style and components; don't rewrite working parts a step doesn't mention.
- **TruCare NGO (Phases 6–9) has no AI and no emotion detection.** Never add Gemini or the emotion service to it.
- Use Firebase emulators and test projects before production changes.

## Known state
See `NOTES.md` (baseline, broken items, security findings, waiting-on-team) and `~/Downloads/TruCare_Phase_Plan/AUDIT_REPORT.md` (full audit and per-task classification).
