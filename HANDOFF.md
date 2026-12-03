# TMM Patente — Session Handoff

## Current Focus
- Step-by-step live API integration (`https://v1.tmmbanglapatente.it`) across all app screens (Steps 1–5 complete & pushed to `main` at `49db210`).

## Recently Completed
- **Step 1 (Auth & Guard):** `AuthScreen.tsx`, `PhoneInputField.tsx`, `FloatingSnackbar.tsx`, `ToastContext.tsx`, `RootNavigator.tsx` (removed guest mode, logout -> `WelcomeScreen`, single-screen `Create Account`).
- **Step 2 (Home):** `homeApi.ts` + `HomeScreen.tsx` (live user name/avatar, streak, readiness, videos/topics/dictionary/signs counts, pull-to-refresh).
- **Step 3 & 4 (Learn, Signs, Dictionary):** `learnApi.ts`, `TopicsScreen.tsx`, `VideoLessonsScreen.tsx`, `ChapterScreen.tsx`, `RoadSignsScreen.tsx`, `DictionaryScreen.tsx` (R2 images, `headword` + `translations`), `LessonPlayerScreen.tsx` (in-app WebView YouTube player fixing Error 153 + per-video thumbnail).
- **Step 5 (Quiz & Exam):** `quizApi.ts`, `StudyModeScreen.tsx`, `QuizQuestionScreen.tsx`, `ExamSimulationScreen.tsx`, `ReviewScreen.tsx` (live `/exams/*`, `/decks/*`, `/errors/review`, `useToast` popups).

## Next Steps
- **Step 6:** Connect remaining screens (`EClassScreen.tsx`, `QuizChallengeScreen.tsx` / `LiveDuelScreen.tsx`, `ProgressScreen.tsx`, `SupportChatScreen.tsx` / `TeacherChatScreen.tsx`, `PracticalDrivingScreen.tsx` / `CarPartsScreen.tsx`, `QuizSettingsScreen.tsx`) to live `/api/v1/*` endpoints and replace remaining `Alert.alert` calls with `useToast()`.

## Notes / Decisions
- `npx tsc --noEmit` passed with 0 errors after Step 5 (`49db210`).
- Physical test phone (`720x1640`) was tested live via Expo Go; YouTube embed requires `<meta name="referrer" content="always">`, `baseUrl: 'https://v1.tmmbanglapatente.it'`, and Chrome Mobile `userAgent`.
- Google/Apple/QR login on `WelcomeScreen.tsx` intentionally show info toasts until backend OAuth config is ready; `android/` is untracked and must not be committed.
