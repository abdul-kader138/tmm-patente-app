# TMM Patente — Session Handoff

## Current Focus
- Live API integration (`https://v1.tmmbanglapatente.it`) screen by screen. Steps 1–5 are on `main` (`49db210`); Phase 6 (6.0–6.11) is complete, including Account & Security.

## Recently Completed
- **Step 1–5 / 6.0–6.5a:** auth guard, home dashboard, learn/topics/videos/signs/dictionary, quiz/exam, progress, E-Class, practical driving, chat (`useChatThread`, 5 s poll), car parts + driving guide; `client.ts` multipart helpers, `useApiResource`, `progressApi.ts`, `chatApi.ts`.
- **Step 6.6:** `QuizSettingsScreen` on `useQuizPreferences` (`tmm:quiz-preferences:v1`); topics/rules from `quizSettingsApi`; custom quiz launches a practice sheet.
- **Step 6.6a/6.6b:** logout awaits `POST /api/v1/auth/logout` then clears token/user; Me header is pinned above the `ScrollView`, so only the sections scroll.
- **Step 6.7–6.10:** `challengeApi.ts` (lobby/invite/state/result) and `paywallApi.ts`/`storeApi.ts` (`expo-iap` 6.7.2) drive QuizChallenge, LiveDuel and Paywall; 404s keep snapshots behind `<DemoBadge />`.
- **Step 6.11 — Account & security:** new `accountApi.ts` (profile, avatar upload/remove, password, export, delete, 2FA setup/confirm/recovery-codes/disable) feeds `AccountSettingsScreen`; the Me avatar gets a camera badge + action sheet, an "Edit profile & security" row with 2FA status, and live metrics (`GET /api/v1/stats/readiness` + saved quiz prefs) replacing `DEFAULT_STUDY_METRICS`. `AuthContext.applyAccountProfile` keeps the session and every screen in sync; every `/api/v1/account/*` route is live, so these screens carry no demo badge.
- **Step 6.12 — Precise Ledger redesign:** `ProfileScreen` and `AccountSettingsScreen` were rebuilt against the TMM Academy "Precise Ledger" reference (`src/theme/ledger.ts`: teal `#0E7490` signal, `#F8FAFC` canvas, white cards, `#E2E8F0` borders, dark variant): tinted icon rows, status badges, avatar action sheet, inline 2FA steps with QR + copyable key, password rule hints and the danger zone. Every `/api/v1/account/*` call, `useToast()` flow, session sync and navigation target is unchanged; no demo badge on either screen.
- **Missing-endpoint policy (b):** demo data is kept *and flagged* — `useApiResource().isDemo`, `overview.pending`, `<DemoBadge />` on Progress, E-Class, Practical, both chats, Car parts, Driving guide, Quiz settings, Quiz challenge, Live duel and Paywall.

## Next Steps
- **Phase 6 complete (6.0–6.11).** Next: on-device QA on a dev build (`expo-iap` needs native linking; Expo Go falls back to an info toast), then the Phase 7 backlog.

## Notes / Decisions
- Still 404: `stats/activity`, `stats/badges`, `/practical/{dashboard,car-parts,guides,book-lesson}`, `topics/custom-quiz`, `exams/settings`, `chat/attachments`, every `duel/*` route and every subscription route (`subscriptions/plans`, `iap/verify`, `iap/restore`).
- Chat sends treat `null` from `chatApi` as "endpoint missing → keep the local echo"; `acceptedMessage()` drops ack-only bodies. Audio is `expo-speech` only; duels poll (no WebSockets).
- Physical test phone `720x1640`; `android/` is untracked. Test script + live/demo matrix live in `USER_FLOW.md`.
