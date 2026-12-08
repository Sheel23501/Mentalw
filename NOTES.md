# TruCare — Working Notes

Kept up to date one plan step at a time. See `../Downloads/TruCare_Phase_Plan/` for the phase files and `AUDIT_REPORT.md` for the full audit (8 Dec 2026).

## Baseline (step 0.1, 8 Dec 2026, branch `sem3-build`)

What was run: `npm install` (592 packages), `npm run build` (passes, 1.02 MB single JS chunk), `npm run dev` (serves on :5173, proxies `/api` to :4000), `node server.js` with no Twilio env (starts fine on :4000 and serves `dist/`), `npm run lint`.

### Broken or not working
- **Sign-in is impossible until a key is supplied**: as of step 0.3 `src/config/firebase.js` reads `VITE_FIREBASE_*` from env (see `.env.example`) and warns in the console when the key is missing. Since step 1.4 the Dockerfile accepts `VITE_FIREBASE_*` and `VITE_API_BASE_URL` as build args.
- **Voice assistant TTS is dead**: `src/utils/useVoiceAssistant.js` calls `http://localhost:8000/api/tts`, the `voice_api` service removed in step 1.2. Leave until the step that reworks the voice assistant; the hook only logs an error when TTS fails.
- **Profile `createdAt` is overwritten on every sign-in**: `saveUserProfile` in `src/services/firestore.js` writes `createdAt: now` with `merge: true` each time. Found in 1.6, not changed (outside the step). Fix when profiles are next touched.
- **Assessment chart always empty**: `AssessmentProgress.jsx` reads `users/{uid}/testResults` (PHQ-9/GAD-7) which nothing writes; the test writes `mental_health_test_results`.
- **`src/pages/Dashboard/PatientHistoryPage.jsx`** has a wrong import path (`../services/firestore`); it is not imported anywhere so the build passes. Dead file.
- **Placeholder pages still routed**: `/dashboard/chat` → `ChatPage.jsx` stub. `TestPage.jsx`, `Login`/`Signup` placeholders in `App.jsx` are unused.
- **Seven zero-byte files**: `src/components/PatientHistory.jsx`, `src/components/ui/{Loading,Modal,Toast}.jsx`, `src/services/{auth,storage}.js`, `src/utils/validation.js`. `README_DEMO.md` is empty.
- **Dead/duplicate code**: `ai.js` (old signalling server), `test-webrtc.js`, `test-gemini.js`, `src/chatbot/openai.js`, `src/services/twilio.js` (expects Twilio secrets in the browser; unused by the call flow).
- ~~Repo weight~~: fixed in step 1.1 (see "History rewrite" below). Working tree ≈5 MB, `.git` ≈2 MB.
- **Video calls use STUN only** (no TURN); calls between different networks will usually fail to connect.
- **UI/prompt mismatch**: UI says "AI Therapist", Gemini prompt says it is not a therapist; no "not an emergency service" notice anywhere; helplines are US numbers (988, 741741).
- ~~Facial emotion monitor~~ and ~~vocal emotion during calls~~: removed in step 1.2 together with `voice_api/`, `requirements.txt` and the `multer` dependency. Only `/api/emotion/text` remains (Phase 2 builds on it).
- **Dockerfile** copies `cv/` into the image and bakes `VITE_GEMINI_API_KEY` into the client bundle.
- Ruled out: the server does **not** crash without Twilio env vars (verified).

### Security (summary; details in AUDIT_REPORT.md §3)
- Real keys existed in git history and were scrubbed in step 1.1, but the repo was public, so they must still be **rotated** (Google API keys for Firebase and Gemini, Twilio Account SID and Auth Token).
- ~~Roles are chosen and written by the browser; `AuthContext` trusts the Firestore field.~~ Fixed in step 1.6: the role is an Auth custom claim set only by `POST /api/auth/register` (server) or the scripts; the client reads it from the ID token. `userProfiles/{uid}.role` is now a server-written copy, but the browser can still overwrite it until the 1.7 rules land. That no longer grants access, but a patient could make themselves appear in the doctor list.
- Doctor `status: pending` (claim + `approvalStatus` in the profile) is recorded but **not enforced** yet. It waits for the admin approval screen.
- Step 1.6 was tested end to end against the Auth + Firestore emulators (25 checks), plus the backfill and make-admin scripts. Not tested: the sign-up UI in a browser (Google popup / phone OTP). Hand test: `npm run emulators`, set the emulator vars from `.env.example` in `.env.local`, then `npm run server` and `npm run dev`, and sign up as a patient and as a doctor.
- ~~No `firestore.rules` / `firebase.json` in the repo.~~ Step 1.7 added `firestore.rules` (wired in `firebase.json`). Tested on the emulator with the app's real service functions as patient, doctor, other doctor, other patient, admin and signed-out (77 checks). **Not deployed** (needs the team; see deploy order under Waiting on the team).
- Step 1.8: `npm run test:rules` runs 31 rules tests (`tests/rules.test.js`, `@firebase/rules-unit-testing` 4.x, which matches firebase 11). All pass. A check that deliberately weakened two rules made 4 tests fail, so the suite catches regressions. Not wired into CI (there is none yet).
- Known gaps kept by team decision in 1.7: any doctor can read every patient profile and every patient's test results (needed by the All Patients tab). Close this once doctor-patient relationships exist. A participant can post a message marked `system` (used for call notices).
- Changed behaviour in 1.7: a doctor's patient history shows only chat reports that doctor wrote (team decision). The sign-up email/role conflict check moved from the browser to `POST /api/auth/register`.
- ~~Gemini key shipped in the bundle; Gemini safety settings all `BLOCK_NONE`.~~ Fixed in step 1.4: Gemini runs in `server/ai.js` with `GEMINI_API_KEY`, default safety settings.
- **AI chat is untested with a live key** since the 1.4 move: the routes were verified with the no-key error path (503) and a stubbed Gemini response only. First thing to test by hand once a (rotated) `GEMINI_API_KEY` is in the server `.env`.
- ~~All `/api/*` routes and Socket.IO `user:register` are unauthenticated.~~ Fixed in step 1.5: every `/api` route and the socket handshake require a Firebase ID token; `user:register` uses the verified uid. Rate limits and env-driven CORS added.
- Step 1.5 is verified for the reject paths only (401 without/with bad tokens, socket refused). A real signed token has not been exercised, which needs the Firebase web key to sign in. Hand test: sign in, open the AI Companion, start a call.

### Lint baseline
`npm run lint`: 1013 problems repo-wide at baseline, of which 283 were in `src/` + `server.js` (249 after step 1.2, 240 after step 1.4) (141 `react/prop-types`, 99 `no-unused-vars`, 21 `no-undef`). The `no-undef` ones were `process` in `server.js`; since 1.4 `eslint.config.js` gives `server.js` and `server/**` Node globals. The rest come from JS inside `cv/.venv_py311`. Not blocking; `cv/` goes away in 1.1.

### npm audit baseline
36 vulnerabilities (4 critical, 21 high). Direct deps flagged: `vite`, `react-router-dom`, `postcss`, plus `multer` 1.x (deprecated). Address with the dependency work in Phase 1, not now.

## History rewrite (step 1.1, 8 Dec 2026)
History was rewritten with `git filter-repo` and force-pushed to all branches on `origin`:
- Removed from every commit: `cv/`, `tmp_uploads/`, `AI_visuals/`, `AI_visuals.zip`, the four root PNGs, `.env`.
- Replaced in every commit: Google API keys (`AIza…`), Twilio Account SID (`AC…`), Twilio Auth Token → `***REMOVED***`.
- All commit hashes changed. **Every teammate must delete their local clone and clone again.** Do not `git pull` into an old clone and do not push from one: that would bring the old history and the keys back. Old-to-new hash map: `.git/filter-repo/commit-map` in this clone; a pre-rewrite backup bundle is kept outside the repo by the maintainer.
- Rotation is still required: GitHub forks and caches may hold the old objects.

## This machine: repo inside iCloud Drive (found 8 Dec 2026)
The repo lives in `~/Documents`, which syncs to iCloud Drive. With the disk at 99% full, macOS offloaded ~180 repo files (147 under `.git/objects`, plus `server.js`, `package.json` and others) to iCloud. Any read of an offloaded file waits for iCloud (about 60 s per file here), so `git diff`, `git status`, clone and push hung. The uv cache (6.3 GB) and npm cache (3.7 GB) were cleared on request, and the files are being downloaded again. **Recommendation:** move the repo out of `~/Documents` (e.g. `~/dev/Mentalw`), or turn off "Optimize Mac Storage" for iCloud Drive. Keep Python venvs outside iCloud too (the emotion service venv is `~/.venvs/trucare-emotion`). **It recurs:** in step 2.3 the same 182 files were offloaded again about 30 minutes after being downloaded, even with 8.7 GB free. Until the repo moves, re-download by reading the files (a parallel read takes about 2 minutes).

## Emotion service (Phase 2)
- Step 2.1: `emotion_service/` FastAPI app, Python 3.11, local RoBERTa go_emotions by default, `EMOTION_PROVIDER=hf` for the hosted API. Verified: "I feel hopeless" returns all 28 labels (sadness 0.664 top); validation 400s; service binds to 127.0.0.1; warm latency ~26 ms (first request ~160 ms after the startup warm-up). The `hf` provider is tested only with a stand-in API (no `HF_TOKEN`). The Docker image was **not built** (Docker daemon not running; the CPU torch 2.15.0 wheel for Python 3.11 was confirmed to exist).
- Step 2.2: `risk`, `keywords_hit` and `risk_reason` added to `/analyze`. Thresholds live in `risk_config.py`, keywords in `keywords.py`, and `tests/` holds 67 pytest tests, all passing. Things for 2.6 to measure: (a) ordinary bereavement scores **high** (sadness 0.92 >= 0.7), which may over-alert counsellors; (b) the model is English-only, so Hindi and Hinglish risk rests on keywords alone; (c) negated phrases count as hits by design. If the model is down, a keyword hit still returns high.
- Step 2.3: `/api/emotion/text` is now a proxy to the service (`server/emotion.js`), with a 5 s timeout and a limit of 60 calls per minute per user. `analyzeEmotion()` is in `src/services/emotion.js`. The old direct Hugging Face call and `HF_TEXT_MODEL` are gone. Verified end to end against the Auth emulator: the frontend helper gets `risk` back in each language, and the server returns 400, 401, 429, and 503 for a down or hanging service. **Gap:** if the service is down, messages get no risk score at all (not even keywords). Until 2.4/2.5 the AI chat's Gemini crisis reply still appends helplines. Revisit when 2.4 stops using Gemini for risk.
- Step 2.4: every patient message is scored. Counsellor chat: after sending, the app posts `{chatId, messageId}` to `/api/emotion/text`; the server reads the caller's own stored message (404 otherwise), scores it, and adds `emotion`, `emotionScore`, `risk`, `keywords_hit`, `riskReason`, `scoredAt` to it with the Admin SDK. AI chat: `/api/ai/chat` scores the latest user message alongside Gemini; RoBERTa's `risk` decides the helpline reply and the header pill (now "Risk: Low/Medium/High" instead of Gemini's "Stress x/10"). Team decisions: AI chat text is still not stored, only a score record in `userProfiles/{uid}/emotionScores` (source `ai_chat` or `counsellor_chat`); if the service is down the AI chat falls back to Gemini's flags for the helpline reply (`risk_source: gemini_fallback`, nothing saved). Rules: scores readable by owner and admins, written by nobody but the server; clients can't create a message carrying score fields (otherwise the server would treat it as already scored). Fixed on the way: the crisis line of the companion prompt sent the literal text `${PRIMARY_HELPLINE.name}` to Gemini (single quotes). Verified: 23/23 e2e checks on the emulators with the real service and a test-only Gemini stand-in; 34/34 rule tests. Scores are only saved when the server has admin access (emulators or the service account); otherwise scoring still runs and the server warns once.
- Deployment: the Node server needs `EMOTION_SERVICE_URL` pointing at the service. No compose file yet; one container per service.

## Waiting on the team
- **Firebase web API key** for project `trucare-76365` (and confirm the key is HTTP-referrer restricted). Until then nobody can sign in locally.
- **Rotate credentials** found in git history: Gemini API key, Hugging Face token, Twilio Account SID / Auth Token / API key, Google OAuth client secret.
- ~~Is the GitHub repo public?~~ Yes; history rewritten in 1.1.
- **Crisis keyword review** (step 2.2): a counsellor and native Hindi speakers should review `emotion_service/keywords.py` (English, Hinglish, Devanagari) for missing phrases and false alarms before production.
- **Firebase service-account JSON — now REQUIRED for production sign-up** (step 1.6): set `FIREBASE_SERVICE_ACCOUNT_PATH` on the server, or `FIREBASE_ADMIN_USE_ADC=true` when hosted on Google Cloud. Without it `POST /api/auth/register` returns 503, so new users cannot finish sign-up and pre-1.6 users cannot be migrated.
- **Deploy order for steps 1.6–1.7 (do not change the order)**: (1) service account on the server, (2) deploy the server with 1.5–1.7, (3) review and apply the backfill (below), (4) `firebase deploy --only firestore:rules --project trucare-76365`. If the rules go out before the backfill, existing users have no role claim and every doctor loses access. Storage has no rules file yet. The app does not use Storage today (AuthPage imports it but never uploads).
- **Deploy-day task for step 1.6**: with the service account in place, run `npm run backfill-claims` (dry run) and review the list of doctors, because before 1.6 anyone could set their own profile role. Then run `npm run backfill-claims -- --apply`, and `npm run make-admin -- <email>` for the first admin.
- **A new `GEMINI_API_KEY`** (server-side only, in `.env`) so AI chat and the doctor's session analysis can be tested end to end after step 1.4.
- **NGO prototype `trucare-ngo-frontend.zip`**: not found on this machine; blocks all of Phases 6–9.
- **Decisions** (see AUDIT_REPORT.md §8): add email+password auth for 3.1; add PHQ-9/GAD-7 or keep the custom test (4.5); keep Twilio Video routes at all.
