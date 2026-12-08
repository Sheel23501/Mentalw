# TruCare — Working Notes

Kept up to date one plan step at a time. See `../Downloads/TruCare_Phase_Plan/` for the phase files and `AUDIT_REPORT.md` for the full audit (8 Dec 2026).

## Baseline (step 0.1, 8 Dec 2026, branch `sem3-build`)

What was run: `npm install` (592 packages), `npm run build` (passes, 1.02 MB single JS chunk), `npm run dev` (serves on :5173, proxies `/api` to :4000), `node server.js` with no Twilio env (starts fine on :4000 and serves `dist/`), `npm run lint`.

### Broken or not working
- **Sign-in is impossible until a key is supplied**: as of step 0.3 `src/config/firebase.js` reads `VITE_FIREBASE_*` from env (see `.env.example`) and warns in the console when the key is missing. The Dockerfile does not yet pass `VITE_FIREBASE_*` as build args; add them when the Dockerfile is reworked (1.1/1.4).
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
- Roles are chosen and written by the browser; `AuthContext` trusts the Firestore field.
- No `firestore.rules` / `firebase.json` in the repo.
- Gemini key shipped in the bundle; Gemini safety settings all `BLOCK_NONE`.
- All `/api/*` routes and Socket.IO `user:register` are unauthenticated.

### Lint baseline
`npm run lint`: 1013 problems repo-wide at baseline, of which 283 were in `src/` + `server.js` (249 after step 1.2) (141 `react/prop-types`, 99 `no-unused-vars`, 21 `no-undef`). The `no-undef` ones are `process` in `server.js`: the ESLint config applies browser globals to Node files. The rest come from JS inside `cv/.venv_py311`. Not blocking; `cv/` goes away in 1.1.

### npm audit baseline
36 vulnerabilities (4 critical, 21 high). Direct deps flagged: `vite`, `react-router-dom`, `postcss`, plus `multer` 1.x (deprecated). Address with the dependency work in Phase 1, not now.

## History rewrite (step 1.1, 8 Dec 2026)
History was rewritten with `git filter-repo` and force-pushed to all branches on `origin`:
- Removed from every commit: `cv/`, `tmp_uploads/`, `AI_visuals/`, `AI_visuals.zip`, the four root PNGs, `.env`.
- Replaced in every commit: Google API keys (`AIza…`), Twilio Account SID (`AC…`), Twilio Auth Token → `***REMOVED***`.
- All commit hashes changed. **Every teammate must delete their local clone and clone again.** Do not `git pull` into an old clone and do not push from one: that would bring the old history and the keys back. Old-to-new hash map: `.git/filter-repo/commit-map` in this clone; a pre-rewrite backup bundle is kept outside the repo by the maintainer.
- Rotation is still required: GitHub forks and caches may hold the old objects.

## Waiting on the team
- **Firebase web API key** for project `trucare-76365` (and confirm the key is HTTP-referrer restricted). Until then nobody can sign in locally.
- **Rotate credentials** found in git history: Gemini API key, Hugging Face token, Twilio Account SID / Auth Token / API key, Google OAuth client secret.
- **Is the GitHub repo (`Sheel23501/Mentalw`) public?** Decides whether step 1.1 must include a git history rewrite.
- **NGO prototype `trucare-ngo-frontend.zip`**: not found on this machine; blocks all of Phases 6–9.
- **Decisions** (see AUDIT_REPORT.md §8): add email+password auth for 3.1; add PHQ-9/GAD-7 or keep the custom test (4.5); keep Twilio Video routes at all.
