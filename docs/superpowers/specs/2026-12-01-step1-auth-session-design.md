# Step 1: Authentication & User Session Integration Design

**Date:** 2026-12-01  
**Target App:** TMM Patente (`d:\Personal\TMM Patente`)  
**Target API:** `https://v1.tmmbanglapatente.it` (Laravel Sanctum / Mobile Bearer API v1)  
**Selected Approach:** Approach 1 — Preserve `WelcomeScreen` (Figma A1) UI unchanged while integrating a full real-API Email/Password, Registration, 2FA, Forgot Password, Google Sign-In, Token Persistence, Guest Mode, and Profile/Logout flow.

---

## 1. Intent & Why
Move `TMM Patente` from purely static/mock screens into Step 1 of its functional stage: real user authentication, persistent Bearer session management, device-fingerprinted login, real user identity & entitlement hydration in `ProfileScreen`, and study-language locale synchronization — with **zero visual regression** on existing Figma-matched screens.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Persistent Auth Session (`AuthContext`):** Hydrate saved Bearer token + cached user from `AsyncStorage` on app launch, validate against the live backend (`GET /api/v1/user` / `GET /api/v1/account` and `GET /api/v1/account/entitlements`), and cleanly handle expired/revoked `401` tokens.
2. **Real Auth Service (`src/api/authApi.ts` & `src/api/client.ts`):**
   - `POST /api/v1/auth/token` (Bearer token issue with `email`, `password`, `device_fingerprint`, `token_name`, optional `cf_turnstile_response`)
   - `POST /api/v1/auth/token/challenge` (2FA TOTP/recovery code challenge completion)
   - `POST /api/v1/auth/register` (`first_name`, `last_name`, `email`, `phone?`, `password`, `password_confirmation`, `consent: true`, `marketing_opt_in?`, `referral_code?`)
   - `POST /api/v1/auth/forgot-password` (`email`)
   - `POST /api/v1/auth/email/verification-notification` (resend verification link)
   - `POST /api/v1/auth/google` (Google OAuth `access_token`, `device_fingerprint`, `remember`)
   - `POST /api/v1/auth/logout` (revoke server token + clear local session)
   - `GET /api/v1/user` / `GET /api/v1/account` + `PUT /api/v1/account` (profile & `locale` sync)
   - `GET /api/v1/account/entitlements` (subscription/premium status)
3. **Auth UI Flow (`AuthScreen`):** Add a clean, themed (`isDark` aware) `Auth` screen in `RootNavigator` with tabs/modes for **Sign In**, **Create Account**, **2FA Challenge**, and **Forgot Password**.
4. **Figma Preservation on Existing Screens:**
   - `WelcomeScreen` retains all Figma A1 visuals/labels (`Continue with Google`, `Continue with Apple`, `Use phone number`, `Studying on another device? Scan to log in`).
   - `LanguageScreen` preserves its exact layout while persisting language selection locally and syncing supported locales (`en`, `it`, `bn`) to `PUT /api/v1/account` when authenticated.
   - `ProfileScreen` retains exact Figma E2 geometry while replacing hardcoded `PROFILE` user/premium/language/logout stubs with live `AuthContext` state (and a clean Guest view when unauthenticated).
5. **Startup & Logout Routing (`RootNavigator`):** Route dynamically between `Welcome`, `Language`, and `MainTabs` based on auth + onboarding state without flicker.

### Non-Goals
- Do **not** wire Home dashboard stats, Chapters, Quiz Engine, Dictionary, Road Signs, Chat, or Duels yet (reserved for Steps 2–8).
- Do **not** redesign `WelcomeScreen`, `LanguageScreen`, or `ProfileScreen`.
- Do **not** add native Google OAuth packages (`expo-auth-session` / `@react-native-google-signin/google-signin`) or `react-native-webview` for Turnstile right now: live backend inspection showed `https://v1.tmmbanglapatente.it/auth/google/redirect` returns empty `client_id=` and `GET /api/v1/auth/meta` returns `captcha_required: false`. Per user decision ("leave unconfigured/missing ones as they currently are"), keep `Continue with Google`, `Continue with Apple`, and `Scan to log in` on `WelcomeScreen` as-is while keeping `authApi.googleSignIn` and `getAuthMeta` ready for future activation.

### Anti-Goals
- Leaving users stuck in fake/hardcoded `Rahim Uddin` state after logging out or logging in as another customer.
- Hanging the splash/startup screen indefinitely if the network is offline or slow (must enforce startup request timeouts and offline cached-user fallback).
- Breaking existing Light/Dark theme behavior or safe-area insets.

---

## 3. Constraints, API Reality & Settled Design Calls
- **Backend Validation Rules (verified against live server & Swagger JSON):**
  - `POST /api/v1/auth/token`: requires `{ email, password, device_fingerprint }` (optional `token_name`, `cf_turnstile_response`). Returns `200` with token, `202` with `{ two_factor_required: true, challenge_token }`, `403` when email is not verified, or `422` validation errors.
  - `POST /api/v1/auth/token/challenge`: requires `{ challenge_token, code }` (6-digit TOTP or recovery code) and returns `{ token }`.
  - `POST /api/v1/auth/register`: requires `{ first_name, last_name, email, password, password_confirmation, consent: true }` (optional `phone`, `marketing_opt_in`, `referral_code`). Returns `201` with `Customer` and sends verification email without issuing a token until verified.
  - `POST /api/v1/auth/email/verification-notification`: verified live to be `auth:sanctum`-protected (returns `401 Unauthenticated` without a session/token). Therefore, on unverified `403` login or `201` registration, `AuthScreen` instructs the user to check their email inbox and click the verification link (and after `201` shows a clear verification-pending banner before switching to Sign In). `authApi.resendVerification()` is exposed for authenticated unverified states.
  - `PUT /api/v1/account`: accepts partial updates `{ locale?: 'en' | 'it' | 'bn', first_name?, last_name?, phone?, marketing_opt_in?, email? }`. Other local study languages (`pa`, `hi`, `ur`) stay in `AsyncStorage` without sending invalid locales to the backend.
  - Protected endpoints (`GET /api/v1/languages`, `/api/v1/user`, `/api/v1/account/entitlements`) require `Authorization: Bearer <token>`.
- **Session & Logout State Precedence (Builder Calls):**
  - `@tmm_patente_guest_mode` (`'true'` when user explicitly taps Skip / Continue as Guest) is stored separately from `@tmm_patente_onboarding_done`. On `logout()`, token + cached user + guest mode are cleared (`onboarding_done` is kept) so cold-start returns to `Welcome` instead of silently entering Guest `MainTabs`, and returning users who sign in again go straight to `MainTabs`.
  - **Locale Precedence:** Local `AsyncStorage` `selectedLang` takes precedence if set on this device (preserving `'pa'`, `'hi'`, `'ur'`); on a fresh device with no local selection, login hydrates `selectedLang` from `user.locale` (`'en' | 'it' | 'bn'`). Selecting `'en' | 'it' | 'bn'` in `LanguageScreen` while authenticated silently syncs `{ locale }` via `PUT /api/v1/account`.

---

## 4. Architecture & Data Flow

### 4.1 Types (`src/api/types.ts`)
Define strict TypeScript interfaces matching the server's OpenAPI schemas:
- `Customer`: `id`, `first_name`, `last_name`, `name`, `email`, `phone`, `marketing_opt_in`, `locale`, `email_verified`, `two_factor_enabled`, `avatar_url`, `referral_code`, `created_at`
- `Entitlements`: `is_active` / `active`, `plan`, `expires_at`, `days_remaining` (normalized defensively to handle either snake_case or nested server shapes)
- `TokenResponse`: `token` (and/or `access_token`), `user?` / `customer?`, `two_factor_required?`, `challenge_token?`
- `RegisterPayload`, `ApiResult<T>` (`{ ok, status, data?, error?, fieldErrors? }`)

### 4.2 Device Fingerprint Utility (`src/utils/deviceInfo.ts`)
- Persists a deterministic per-install `device_fingerprint` string in `AsyncStorage` (`@tmm_patente_device_fingerprint`), formatted cleanly (e.g., `tmm-patente-<platform>-<random>`) under 255 chars, plus `getDeviceName()` (`TMM Patente Android` / `TMM Patente iOS`).

### 4.3 API Client (`src/api/client.ts`)
Upgrade `ApiClient`:
- Token persistence (`@tmm_patente_auth_token`) + optional `clearSession()` callback on `401` so expired tokens automatically log the local session out cleanly.
- Structured Laravel error parsing: extracts `json.message` and flattens `json.errors` validation arrays (`email`, `password`, etc.) cleanly without crashing on HTML or empty `204` responses.
- Request timeout helper (`AbortController`, default 15s; 4s on startup hydration).
- Retains `get`, `post`, `put`, `delete` typed helpers returning parsed JSON on success and throwing a structured `ApiError` (`status`, `message`, `errors`) on failure so callers in both Step 1 and Steps 2–8 have consistent error handling.

### 4.4 Auth & Account Service (`src/api/authApi.ts`)
Clean functions wrapping `api` + `deviceInfo`:
- `getAuthMeta()` -> `GET /api/v1/auth/meta`
- `loginWithToken(email, password)` -> `POST /api/v1/auth/token` (handles `200` token issue, `202` `two_factor_required` + `challenge_token`, `403` unverified email, `422` validation errors)
- `completeTokenChallenge(challengeToken, code)` -> `POST /api/v1/auth/token/challenge`
- `registerCustomer(payload)` -> `POST /api/v1/auth/register`
- `forgotPassword(email)` -> `POST /api/v1/auth/forgot-password`
- `resendVerification()` -> `POST /api/v1/auth/email/verification-notification`
- `googleSignIn(accessToken)` -> `POST /api/v1/auth/google`
- `fetchCurrentUser()` -> calls `GET /api/v1/user` (with fallback normalize if wrapped in `{ data }` or `{ user }`)
- `fetchEntitlements()` -> calls `GET /api/v1/account/entitlements` (returns `null` gracefully if `404`/unauthenticated)
- `updateAccountProfile(patch)` -> `PUT /api/v1/account`
- `logoutServer()` -> `POST /api/v1/auth/logout`

### 4.5 Global Auth Context (`src/context/AuthContext.tsx`)
Provides `{ user, entitlements, isAuthenticated, isLoading, isGuest, onboardingDone, guestMode, selectedLang, italianSideBySide, signIn, submit2FAChallenge, register, requestPasswordReset, resendVerification, logout, enterGuestMode, completeOnboarding, refreshSession, updateStudyLanguage }`:
- **Startup Hydration:**
  1. Reads `@tmm_patente_auth_token`, cached `@tmm_patente_user`, `@tmm_patente_onboarding_done`, `@tmm_patente_guest_mode`, `@tmm_patente_selected_lang`, `@tmm_patente_italian_side_by_side`.
  2. Renders a themed container (`colors.background`) while AsyncStorage hydrates.
  3. If a token exists, marks session active with cached user (offline-resilient) and refreshes `fetchCurrentUser()` + `fetchEntitlements()` in parallel (with a 4s race timeout if first launch). If `401` is returned, clears token + cached user and moves to Guest/Welcome state.
- **Locale Sync:** Syncs `selectedLang` (`en`, `bn`, `it`, `pa`, `hi`, `ur`) and `italianSideBySide` with `AsyncStorage`. Local `selectedLang` wins on the current device; if unset on a fresh device, `signIn`/`refreshSession` hydrates from `user.locale` (`en|it|bn`). When `selectedLang` changes to `'en' | 'it' | 'bn'` while authenticated, silently syncs `{ locale }` via `PUT /api/v1/account`.

### 4.6 Screen Integrations & Navigation
1. **Routes (`src/navigation/types.ts` & `RootNavigator.tsx`):**
   - Add `Auth: { initialMode?: 'login' | 'register' } | undefined` to `RootStackParamList`.
   - `RootNavigator` determines initial route after `isLoading === false`:
     - If `isAuthenticated` -> `MainTabs`
     - Else if `guestMode` -> `MainTabs`
     - Else -> `Welcome`
   - Register an `onUnauthorized` handler inside `AuthContext` so invalid `401` sessions clear local tokens cleanly.
2. **`WelcomeScreen.tsx` (Figma A1 preserved):**
   - `Use phone number` button -> `navigation.navigate('Auth', { initialMode: 'login' })`.
   - `Continue with Google`, `Continue with Apple`, and `Scan to log in` footer remain unchanged per user request ("leave unconfigured ones as-is for now").
3. **`AuthScreen.tsx` (New screen matching app design tokens):**
   - Follows exact `TMM Patente` Light/Dark palette (`#F5F7FB` / `#0A0E18` background, `#FFFFFF` / `#131A2A` cards, `#2D5BFF` / `#5B7CFF` primary button, back button matching `LanguageScreen`).
   - Segmented switcher: **Sign In** | **Create Account**.
   - Inline validation (email format, password min 8 chars, matching `password_confirmation`, required `consent` checkbox on Sign Up) + loading spinner + inline server error banner (`422` validation details, `403` unverified email notice instructing user to check their verification email inbox).
   - Post-registration (`201`): displays clear verification-pending confirmation banner ("Account created! Check your email to verify before signing in.") and switches smoothly to Sign In mode with email pre-filled.
   - Dedicated inline **2FA Verification View** when `/api/v1/auth/token` returns `202` / `two_factor_required: true`, calling `POST /api/v1/auth/token/challenge` with `{ challenge_token, code }`.
   - Clean **Forgot Password Modal** (`POST /api/v1/auth/forgot-password`).
   - Subtle `"Continue as Guest"` footer CTA -> sets Guest mode and navigates to `Language` (if `!onboardingDone`) or `MainTabs`.
   - On successful login: if `!onboardingDone` -> navigates to `Language`; else resets stack to `MainTabs`.
4. **`LanguageScreen.tsx`:**
   - Uses `AuthContext`'s `selectedLang`, `italianSideBySide`, `updateStudyLanguage`, `enterGuestMode`, and `completeOnboarding`.
   - `"Skip"` button: marks `onboardingDone = true`, calls `enterGuestMode()` if not authenticated, and navigates `replace('MainTabs')`.
   - `"Continue"` button: marks `onboardingDone = true`, ensures `guestMode` is active if unauthenticated, syncs locale if authenticated, and navigates `goBack()` if returning from `ProfileScreen` (when `navigation.canGoBack()` and coming from `MainTabs`), else `replace('MainTabs')`.
5. **`ProfileScreen.tsx` (Figma E2 preserved):**
   - Replaces hardcoded `PROFILE` user fields with live `user` and `entitlements` from `useAuth()`:
     - Authenticated: displays real initials, `user.name`, `ID ${user.id} · ${user.email}`, real premium pill (`Full version · until <date>` or `Get the full version`).
     - Guest: displays `Guest Learner`, `Not signed in · Tap to sync progress`, and interactive pill `Sign in / Create account` (navigates to `Auth`).
   - `Study language` row dynamically displays the active language name (`English`, `Bangla`, `Punjabi`, `Hindi`, `Urdu`, `Italiano`).
   - `Log out` row (authenticated): confirms Alert, calls real `await logout()` (`POST /api/v1/auth/logout` + clears token, cached user, and `guestMode`), and resets stack to `Welcome`. When Guest, displays `Sign in / Register` and opens `Auth`.

---

## 5. Verification Plan for Step 1
1. `npx tsc --noEmit` passes with 0 errors.
2. Live backend verification (using a real test customer via `POST /api/v1/auth/register` or user-provided credentials, and verifying live `POST /api/v1/auth/token`, `GET /api/v1/user`, `PUT /api/v1/account`, `POST /api/v1/auth/logout` JSON responses).
3. Emulator verification (`emulator-5554`):
   - Fresh launch lands on `WelcomeScreen` (Figma A1 visually intact).
   - Tapping `Use phone number` opens `AuthScreen` (Light & Dark mode verified).
   - Validation errors, Forgot Password, Registration, and Guest Skip/Continue flows work end-to-end.
   - Logging in persists session across app reload and displays real user info & real Logout in `ProfileScreen`.
   - Logging out clears token and returns to `WelcomeScreen`.
