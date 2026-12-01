# Step 1: Authentication & User Session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement production-ready real-API authentication, persistent Bearer token session management, onboarding/guest state routing, and live profile/locale synchronization across `TMM Patente` without altering any Figma mockup visuals.

**Architecture:** Clean layered architecture: typed contracts (`src/api/types.ts`) and persistent device fingerprint (`src/utils/deviceInfo.ts`) feed an upgraded fetch wrapper (`src/api/client.ts`) and dedicated auth service (`src/api/authApi.ts`), consumed by `AuthContext` (`src/context/AuthContext.tsx`) which drives `RootNavigator`, `WelcomeScreen`, `AuthScreen`, `LanguageScreen`, and `ProfileScreen`.

**Tech Stack:** React Native 0.88, Expo 58, TypeScript, React Navigation 7, AsyncStorage, Laravel Sanctum Mobile Bearer API (`https://v1.tmmbanglapatente.it`).

**Spec:** [2026-12-01-step1-auth-session-design.md](file:///d:/Personal/TMM%20Patente/docs/superpowers/specs/2026-12-01-step1-auth-session-design.md)

## Global Constraints
- Zero Figma visual regression on existing screens (`WelcomeScreen`, `LanguageScreen`, `ProfileScreen`).
- Preserve existing Light/Dark theming (`useTheme`) and Android/iOS safe-area handling (`getHeaderTopInset`, `useSafeAreaInsets`).
- Live endpoint contract fidelity against `https://v1.tmmbanglapatente.it` OpenAPI (`POST /api/v1/auth/token`, `device_fingerprint`, `consent: true` on register, `locale` limited to `'en' | 'it' | 'bn'`).
- Never install unrequested native deps (`expo-auth-session`, `react-native-webview`) in Step 1; leave `Continue with Google`, `Continue with Apple`, and `Scan to log in` on `WelcomeScreen` unchanged.

## Review Focus
- `401 Unauthorized` on protected endpoints or expired tokens must trigger `onUnauthorized` to wipe local session cleanly without crashing.
- `403` unverified email on login or `201` register must NOT invoke `/api/v1/auth/email/verification-notification` unauthenticated (server returns 401); show inbox verification notice instead.
- App launch while offline with a saved token must not hang or unexpectedly log the user out (4s startup refresh timeout + cached `@tmm_patente_user` fallback).
- Explicit `logout()` clears `@tmm_patente_guest_mode` so app restarts land on `Welcome` (not Guest `MainTabs`), while preserving `@tmm_patente_onboarding_done`.
- Selecting `'pa' | 'hi' | 'ur'` in `LanguageScreen` saves locally without calling `PUT /api/v1/account` with an invalid locale enum.

---

### Task 1: Auth Types & Persistent Device Fingerprint

**Files:**
- Create: `src/api/types.ts`
- Create: `src/utils/deviceInfo.ts`

**Interfaces:**
- Produces: `Customer`, `Entitlements`, `ApiErrorShape`, `LoginResult`, `RegisterPayload`, `UpdateAccountPayload`; `getDeviceFingerprint(): Promise<string>`, `getDeviceTokenName(): string`

- [ ] **Step 1:** Create `src/api/types.ts` with OpenAPI-accurate interfaces for `Customer`, `Entitlements`, `AuthMeta`, `LoginTokenResponse`, `TwoFactorChallengeResponse`, `RegisterPayload`, `UpdateAccountPayload`.
- [ ] **Step 2:** Create `src/utils/deviceInfo.ts` generating & persisting a deterministic `device_fingerprint` (< 255 chars) in `AsyncStorage` under `@tmm_patente_device_fingerprint`, plus `getDeviceTokenName()`.
- [ ] **Step 3:** Run `npx tsc --noEmit` to verify zero TypeScript errors.

---

### Task 2: API Client Upgrade

**Files:**
- Modify: `src/api/client.ts`

**Interfaces:**
- Consumes: `@react-native-async-storage/async-storage`
- Produces: `ApiError` class (`status`, `message`, `errors`), `api.init()`, `api.setToken(token | null)`, `api.getToken()`, `api.setUnauthorizedHandler(fn)`, `api.get/post/put/delete`

- [ ] **Step 1:** Add `ApiError` class with `status`, `message`, `errors?: Record<string, string[]>` and helper `extractErrorMessage(data, status)`.
- [ ] **Step 2:** Update `ApiClient` with 15s default timeout (`AbortController`), custom `timeoutMs` option on `request`, `setUnauthorizedHandler` invocation on `401` (when a token was attached), and clean empty/non-JSON response handling.
- [ ] **Step 3:** Run unit verification of `extractErrorMessage` & `ApiError` via Node + `npx tsc --noEmit`.

---

### Task 3: Auth & Account Service

**Files:**
- Create: `src/api/authApi.ts`

**Interfaces:**
- Consumes: `api`, `ApiError` from `./client`; types from `./types`; `getDeviceFingerprint`, `getDeviceTokenName` from `../utils/deviceInfo`
- Produces: `authApi.getAuthMeta()`, `authApi.loginWithToken(email, password)`, `authApi.completeTokenChallenge(challengeToken, code)`, `authApi.register(payload)`, `authApi.forgotPassword(email)`, `authApi.resendVerification()`, `authApi.googleSignIn(accessToken)`, `authApi.fetchCurrentUser()`, `authApi.fetchEntitlements()`, `authApi.updateAccount(patch)`, `authApi.logout()`

- [ ] **Step 1:** Implement `src/api/authApi.ts` normalizing response shapes defensively (`token` / `access_token` / `plainTextToken`, `{ data }` / `{ user }` / direct `Customer` payloads, and `entitlements`).
- [ ] **Step 2:** Verify all payloads match live Swagger (`device_fingerprint` on `/auth/token`, `{ challenge_token, code }` on `/auth/token/challenge`, `{ first_name, last_name, email, password, password_confirmation, consent, phone?, marketing_opt_in?, referral_code? }` on `/auth/register`).
- [ ] **Step 3:** Run `npx tsc --noEmit` and live non-mutating API smoke test against `https://v1.tmmbanglapatente.it` (`/auth/meta`, validation check on `/auth/token`).

---

### Task 4: Global AuthContext

**Files:**
- Create: `src/context/AuthContext.tsx`

**Interfaces:**
- Consumes: `authApi`, `api`, `ApiError`, `AsyncStorage`
- Produces: `AuthProvider`, `useAuth()` hook exposing `user`, `entitlements`, `isAuthenticated`, `isLoading`, `isGuest`, `onboardingDone`, `guestMode`, `selectedLang`, `italianSideBySide`, `signIn`, `submit2FAChallenge`, `register`, `requestPasswordReset`, `resendVerification`, `logout`, `enterGuestMode`, `completeOnboarding`, `refreshSession`, `updateStudyLanguage`, `setItalianSideBySidePref`

- [ ] **Step 1:** Implement `AuthContext.tsx` with concurrency-safe `authEpochRef`, startup AsyncStorage hydration (`token`, `cachedUser`, `onboardingDone`, `guestMode`, `selectedLang`, `italianSideBySide`), and background 4s-raced refresh of `/api/v1/user` + `/api/v1/account/entitlements`.
- [ ] **Step 2:** Wire `api.setUnauthorizedHandler` inside `AuthContext` so `401` clears local session cleanly without crashing.
- [ ] **Step 3:** Implement locale sync rule: local `selectedLang` takes precedence if set; otherwise hydrate from `user.locale`; updates to `'en' | 'it' | 'bn'` sync `PUT /api/v1/account` when authenticated.
- [ ] **Step 4:** Run `npx tsc --noEmit`.

---

### Task 5: Navigation, Auth Route & App Provider

**Files:**
- Modify: `src/navigation/types.ts`
- Modify: `src/navigation/RootNavigator.tsx`
- Modify: `App.tsx`

- [ ] **Step 1:** Add `Auth: { initialMode?: 'login' | 'register' } | undefined` to `RootStackParamList` in `src/navigation/types.ts`.
- [ ] **Step 2:** Wrap `AppContent` in `AuthProvider` inside `App.tsx`.
- [ ] **Step 3:** Update `RootNavigator.tsx` to read `{ isLoading, isAuthenticated, guestMode }` from `useAuth()`, render a clean themed loading view while `isLoading`, compute `initialRouteName` (`isAuthenticated || guestMode ? 'MainTabs' : 'Welcome'`), and register `<Stack.Screen name="Auth" component={AuthScreen} />`.
- [ ] **Step 4:** Run `npx tsc --noEmit`.

---

### Task 6: AuthScreen, WelcomeScreen & LanguageScreen Integration

**Files:**
- Create: `src/screens/auth/AuthScreen.tsx`
- Modify: `src/screens/auth/WelcomeScreen.tsx`
- Modify: `src/screens/auth/LanguageScreen.tsx`

- [ ] **Step 1:** Create `src/screens/auth/AuthScreen.tsx` supporting Light & Dark modes with Sign In / Create Account tabs, inline validation, 2FA verification step (`two_factor_required`), Forgot Password modal, `403` email-verification notice, post-registration `201` verification banner -> Sign In switch, and `"Continue as Guest"` footer CTA.
- [ ] **Step 2:** Update `WelcomeScreen.tsx` line 165 (`Use phone number`) to navigate to `'Auth'` (`{ initialMode: 'login' }`), leaving Google, Apple, and QR footer untouched as requested.
- [ ] **Step 3:** Update `LanguageScreen.tsx` to read/update `selectedLang`, `italianSideBySide`, `updateStudyLanguage`, `setItalianSideBySidePref`, `enterGuestMode`, `completeOnboarding` via `useAuth()`, and handle both initial onboarding (`replace('MainTabs')`) and re-entry from Profile (`goBack()`).
- [ ] **Step 4:** Run `npx tsc --noEmit`.

---

### Task 7: ProfileScreen Live Session Integration

**Files:**
- Modify: `src/screens/profile/ProfileScreen.tsx`

- [ ] **Step 1:** Connect `ProfileScreen` to `useAuth()` (`user`, `entitlements`, `isAuthenticated`, `selectedLang`, `logout`).
- [ ] **Step 2:** Render live user initials, full name, `ID <id> · <email>`, and entitlement badge when authenticated; render `Guest Learner` / `Not signed in` / `Sign in / Create account` pill when Guest while preserving exact layout dimensions.
- [ ] **Step 3:** Update `Study language` value dynamically from `selectedLang`, and wire `Log out` row to `await logout()` + `navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] })` (or open `Auth` when Guest).
- [ ] **Step 4:** Run `npx tsc --noEmit`.

---

### Task 8: End-to-End Verification & Git Push

- [ ] **Step 1:** Run `npx tsc --noEmit` (0 errors).
- [ ] **Step 2:** Run live API test against `https://v1.tmmbanglapatente.it` verifying `/auth/meta`, `/auth/token`, `/auth/forgot-password`, and error parsing.
- [ ] **Step 3:** Verify in Android emulator (`emulator-5554`): Welcome -> `Use phone number` -> `AuthScreen` (Light/Dark, validation, register/forgot password, Guest -> Language -> MainTabs -> Profile -> Sign In / Log out).
- [ ] **Step 4:** Commit changes cleanly and push to `origin/main`.
