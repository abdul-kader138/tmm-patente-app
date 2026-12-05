# TMM Patente — End-to-End User Flow

Base API: `https://v1.tmmbanglapatente.it` (Laravel REST, bearer token in `@tmm_patente_auth_token`).
Every screen reads data through `src/api/*`; screen code never calls `fetch` directly.

Legend used below:

- **Live** — the route answers today (`401` without a token, `422` on empty body); data comes from the backend.
- **Mixed** — part of the screen is live, the rest keeps its design snapshot.
- **Demo** — every candidate route answers `404`; the design snapshot stays on screen behind `<DemoBadge />` ("Demo Preview · API Pending"), and missing-endpoint policy (b) applies.

## 1. End-to-End User Journey

### Step 1 — App launch

1. `App.tsx` → `RootNavigator` shows a centered spinner while `AuthContext.isLoading` is true.
2. No session → unauthenticated stack: **Welcome** → **Auth**.
3. Session restored from AsyncStorage → authenticated stack: **Language** on a first run (`onboardingDone === false`), otherwise **MainTabs** (bottom tabs: Home, Learn, Practice, Dictionary, Me).

### Step 2 — Language (onboarding)

1. Open **Language** (first login, or Me → Language).
2. Pick the study language (Bengali / Italian / English) and confirm; `completeOnboarding` persists it and resets the stack to `MainTabs` (or returns to Profile when opened with `fromProfile`).
3. No API call here: the choice is stored locally.

### Step 3 — Login / Register

1. **Auth** screen, login mode: `POST /api/v1/auth/token` (email + password) returns the bearer token.
2. Register mode: `POST /api/v1/auth/register` (422 = validation feedback is rendered inline).
3. Password recovery: `POST /api/v1/auth/forgot-password`; Google sign-in: `POST /api/v1/auth/google`; server capabilities are read from `GET /api/v1/auth/meta`.
4. After login the app hydrates the profile with `GET /api/v1/user` and premium state with `GET /api/v1/account/entitlements`.
5. Logout (Me → Log out) calls `POST /api/v1/auth/logout` first, then clears the token, cached user and guest flag.

### Step 4 — Home

1. **Home** builds one dashboard from `GET /api/v1/stats/readiness`, `/api/v1/streak`, `/api/v1/exams/history`, `/api/v1/learning/latest` and small previews of videos/topics/dictionary/signs/batches.
2. Readiness %, streak, latest activity and counters come from the backend; pull down to refresh.
3. Entry points: Me avatar (line 173), Support chat, Progress, Mock exam, Learn, Topics, Dictionary, E-Class, Road signs, Study mode, Quiz challenge.

### Step 5 — Learn / Dictionary

1. **Learn** tab = `VideoLessonsScreen` (`GET /api/v1/videos`), then `LessonPlayerScreen` (`GET /api/v1/videos/{id}`).
2. **Topics** (`GET /api/v1/topics`) → **Chapter** (`GET /api/v1/topics`, deck progress from `GET /api/v1/decks/{topicId}/progress`) → Study mode or Practice.
3. **Road signs** (`GET /api/v1/signs`), **E-Class** (`GET /api/v1/batches`, `GET /api/v1/batches/{id}/classes`) and **Practical driving** (`/api/v1/practical/dashboard`, 404 → demo).
4. **Dictionary** tab: `GET /api/v1/dictionary` (thumbnails are absolute URLs, with placeholder fallback).

### Step 6 — Quiz (practice deck)

1. Chapter → "Practice" opens **QuizQuestion** with `GET /api/v1/topics/{topicId}/questions`.
2. Every Vero/Falso answer posts `POST /api/v1/decks/{topicId}/answer` (`{ question_id, answer }`); failures are silent so the session keeps working offline.
3. The feedback sheet shows the explanation and "Next question"; on the last card the button becomes "Finish quiz" and returns to the previous screen.
4. Custom quiz: Me → **Quiz settings** → start. Topics are live (`GET /api/v1/topics`); `/api/v1/exams/settings` and `POST /api/v1/topics/custom-quiz` are 404, so the sheet falls back to a normal practice set after an info toast.

### Step 7 — Mock exam

1. Home → "Mock exam" opens **ExamSimulation**: `POST /api/v1/exams/start` returns the exam id, duration and questions.
2. Each answer posts `POST /api/v1/exams/{examId}/answer`; the timer is server-driven when the payload provides one.
3. Finishing (or time-up) calls `POST /api/v1/exams/{examId}/finish`, then `GET /api/v1/exams/history` for the trend bars, and navigates to **ExamResult** (score, pass at ≤ 3 errors, history, mistakes).
4. "Review errors" opens **Review**: `GET /api/v1/errors/review`; a mistake can relaunch `QuizQuestion` as practice.

### Step 8 — Progress check (what to watch)

1. Home → progress card, or Me → **Progress**. `ProgressScreen` uses `useApiResource(fetchProgressOverview)` and refetches on focus, so returning from a quiz is enough to see new numbers.
2. Live blocks: readiness (`GET /api/v1/stats/readiness`), question counts, daily average, topic mastery (`GET /api/v1/topics`).
3. Snapshot blocks: the weekly activity chart (`GET /api/v1/stats/activity` → 404) and badges (`GET /api/v1/stats/badges` → 404). When the readiness payload itself carries a daily series, the chart is filled from it.
4. Expectation for a test run: answer a deck or a mock exam, go back to Progress → readiness/questions/daily average change (pull to refresh if the screen was already focused), while the chart and badges stay as the design snapshot.

### Step 9 — Challenge & live duel

1. **Practice** tab (`QuizChallengeScreen`): lobby, player code, live-quiz slot, open invites and recent duels.
2. `/api/v1/duel/*` is fully unpublished, so the lobby renders its snapshot behind `<DemoBadge />`; "Challenge a friend"/"Random opponent" still open **LiveDuel** after an info toast.
3. **LiveDuel** polls `GET /api/v1/duel/{roomId}/state` every 2 s while a room is active (no poll when the room is waiting/finished or while the app is on the snapshot).
4. On finish the score is posted through `submitChallengeResult`; a 404/offline result is queued in AsyncStorage (`tmm:challenge-results:v1`) and retried from the lobby.

### Step 10 — Premium (paywall)

1. Me -> "Go Premium" (or any locked-feature prompt) opens **Paywall**: plans come from `GET /api/v1/subscriptions/plans` and fall back to the design snapshot behind `<DemoBadge />` while the route is 404.
2. On mount the screen warms `expo-iap`: localised store prices replace the snapshot prices when the products exist.
3. **Continue** opens the store sheet, then posts the receipt to `/api/v1/iap/verify`; the backend is the source of truth and `refreshSession()` re-hydrates `entitlements` so the profile and every locked feature update immediately.
4. **Restore purchase** replays the store history through `/api/v1/iap/restore` and then `refreshSession()`.
5. Expo Go has no billing module: the screen still renders, and Continue/Restore explain that a Play Store / App Store build is required (info toast, no fake entitlement).

### Step 11 — Account & security

1. Me -> **Edit profile & security** opens **AccountSettings**: `GET /api/v1/account` fills the photo, names, email, phone and preferred locale (`en` / `bn` / `it`).
2. Profile photo: the camera badge on the Me avatar or "Change photo" posts multipart `avatar` (JPG/PNG/WEBP, max 5 MB) to `POST /api/v1/account/avatar`; **Remove** calls `DELETE /api/v1/account/avatar`. The returned URL is merged into `AuthContext`, so Home and Me repaint without a reload.
3. **Save changes** -> `PUT /api/v1/account` (`first_name`, `last_name`, `email`, `phone`, `locale`); 422 validation messages arrive as toasts, never `Alert`.
4. **Update password** -> `PUT /api/v1/account/password` (`current_password`, `password`, `password_confirmation`); the screen also enforces minimum 8 characters and a matching confirmation.
5. Two-factor: opening the card while 2FA is off calls `POST /api/v1/account/two-factor/setup`, which returns `{ secret, qr_code_svg }` (rendered as SVG, with a locally generated QR fallback) plus a copyable setup key; `POST .../confirm` with the 6-digit code enables it and shows `recovery_codes`; `POST .../recovery-codes` (password) rotates them; `DELETE /api/v1/account/two-factor` (password) disables it. The Me row reflects `2FA on` / `2FA off`.
6. Privacy: **Export account data** (`GET /api/v1/account/export`) opens the share sheet with the JSON payload; **Permanently delete my account** requires the password, asks for confirmation through `showConfirm`, calls `DELETE /api/v1/account` and signs the device out afterwards.
7. Me metrics are live: readiness from `GET /api/v1/stats/readiness`, quiz summary from `useQuizPreferences` (last saved question count and time limit), and offline downloads read "None yet" until the offline-pack phase.

## 2. Live API vs Demo Preview

| Screen (route) | Backing endpoint(s) | Status |
| --- | --- | --- |
| Welcome / Language (`Welcome`, `Language`) | none (local storage) | Local |
| Auth (`Auth`) | `auth/meta`, `auth/token`, `auth/register`, `auth/forgot-password`, `auth/google` | **Live** |
| Home (`MainTabs → Home`) | `stats/readiness`, `streak`, `exams/history`, `learning/latest`, previews | **Live** |
| Video lessons (`Learn`) | `videos` | **Live** |
| Lesson player (`LessonPlayer`) | `videos/{id}` | **Live** |
| Topics (`Topics`) | `topics`, `stats/readiness` | **Live** |
| Chapter (`Chapter`) | `topics`, `decks/{topicId}/progress` | **Live** |
| Study mode (`StudyMode`) | `topics/{id}/questions` | **Live** (read-only) |
| Quiz deck (`QuizQuestion`) | `topics/{id}/questions`, `POST decks/{id}/answer` | **Live** |
| Quiz settings (`QuizSettings`) | `topics` live; `exams/settings`, `topics/custom-quiz` → 404 | **Mixed** |
| Mock exam (`ExamSimulation`) | `exams/start`, `POST exams/{id}/answer` | **Live** |
| Exam result (`ExamResult`) | `exams/{id}/finish`, `exams/history` | **Live** |
| Review errors (`Review`) | `errors/review` | **Live** |
| Road signs (`RoadSigns`) | `signs` | **Live** |
| E-Class (`EClass`) | `batches`, `batches/{id}/classes` | **Live** |
| Dictionary (`Dictionary`) | `dictionary` | **Live** |
| Profile (`Me`) | `account`, `stats/readiness`; quiz prefs from AsyncStorage | **Live** |
| Account & security (`AccountSettings`) | `account`, `account/avatar`, `account/password`, `account/export`, `account/two-factor/*` | **Live** |
| Progress (`Progress`) | `stats/readiness`, `stats/activity` → 404, `stats/badges` → 404 | **Mixed** |
| Support chat (`SupportChat`) | `chat/messages` live; `chat/attachments` → 404 | **Mixed** |
| Teacher chat (`TeacherChat`) | `chat/messages` live; `chat/attachments` → 404 | **Mixed** |
| Practical driving (`PracticalDriving`) | `practical/dashboard` → 404 | **Demo** |
| Car parts (`CarParts`) | `practical/car-parts` → 404 | **Demo** |
| Driving guide (`DrivingGuide`) | `practical/guides` → 404 | **Demo** |
| Quiz challenge (`QuizChallenge`) | `duel/lobby`, `duel/invite`, `duel/result` → 404 | **Demo** |
| Live duel (`LiveDuel`) | `duel/{id}/state` → 404 | **Demo** |
| Paywall (`Paywall`) | `subscriptions/plans`, `iap/verify`, `iap/restore` → 404; store via `expo-iap` (dev build) | **Mixed** |

## 3. Testing checklist

- Demo screens start with the demo badge, then hide it as soon as the payload arrives; a 404 keeps it and the snapshot.
- Non-404 failures (500, timeout, expired session) show a red banner with **Retry**; the snapshot stays usable.
- Pull-to-refresh is available on Home, Learn, Topics, Chapter, E-Class, Progress, Quiz settings, Quiz challenge; LiveDuel offers Retry only.
- Quiz answers post in the background and never block the UI; the same is true for duel results (queued until the route exists).
- Screens refetch on focus, so a round trip (quiz → back → Progress) is enough to see the live numbers change.
- Paywall purchases need a development build (`npx expo run:android`); in Expo Go Continue/Restore show an info toast instead of charging, and the plan cards stay on the snapshot.
- Account & security is fully live and has no demo snapshot: 401/422/500 surface as toasts or the red retry banner, the avatar round-trip updates Me immediately, and deleting the account returns to the signed-out tabs.

## 4. Known gaps (404 today)

`stats/activity`, `stats/badges`, `practical/dashboard`, `practical/car-parts`, `practical/guides`, `practical/book-lesson`, `topics/custom-quiz`, `exams/settings`, `chat/attachments`, every `duel/*` route (lobby, invite, result, `{id}/state`) and every subscription route (`subscriptions/plans`, `iap/verify`, `iap/restore`).

Verification: `npx tsc --noEmit` (0 errors).
