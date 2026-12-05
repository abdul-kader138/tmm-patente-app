import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, ApiError } from '../api/client';
import { authApi } from '../api/authApi';
import {
  BackendLocale,
  Customer,
  Entitlements,
  RegisterPayload,
  StudyLanguageCode,
} from '../api/types';

const STORAGE_KEYS = {
  USER: '@tmm_patente_user',
  ENTITLEMENTS: '@tmm_patente_entitlements',
  ONBOARDING_DONE: '@tmm_patente_onboarding_done',
  GUEST_MODE: '@tmm_patente_guest_mode',
  SELECTED_LANG: '@tmm_patente_selected_lang',
  ITALIAN_SIDE: '@tmm_patente_italian_side_by_side',
} as const;

export const STUDY_LANGUAGE_LABELS: Record<StudyLanguageCode, string> = {
  en: 'English',
  bn: 'Bangla',
  pa: 'Punjabi',
  hi: 'Hindi',
  ur: 'Urdu',
  it: 'Italiano',
};

const VALID_LANG_CODES = new Set<StudyLanguageCode>(['en', 'bn', 'pa', 'hi', 'ur', 'it']);

const isBackendLocale = (code: StudyLanguageCode): code is BackendLocale =>
  code === 'en' || code === 'it' || code === 'bn';

export interface AuthActionResult {
  ok: boolean;
  twoFactorRequired?: boolean;
  challengeToken?: string;
  emailUnverified?: boolean;
  message?: string;
  error?: string;
  status?: number;
}

interface AuthContextValue {
  user: Customer | null;
  entitlements: Entitlements | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  isLoading: boolean;
  onboardingDone: boolean;
  guestMode: boolean;
  selectedLang: StudyLanguageCode;
  italianSideBySide: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  submit2FAChallenge: (challengeToken: string, code: string) => Promise<AuthActionResult>;
  register: (payload: RegisterPayload) => Promise<AuthActionResult>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  resendVerification: () => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  enterGuestMode: () => Promise<void>;
  completeOnboarding: (options?: { asGuest?: boolean }) => Promise<void>;
  refreshSession: () => Promise<void>;
  /** Merges a freshly loaded account profile into the cached session (avatar, name, phone, 2FA flag). */
  applyAccountProfile: (patch: Partial<Customer>) => Promise<void>;
  updateStudyLanguage: (code: StudyLanguageCode) => Promise<void>;
  setItalianSideBySidePref: (enabled: boolean) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<Customer | null>(null);
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [guestMode, setGuestMode] = useState(false);
  const [selectedLang, setSelectedLang] = useState<StudyLanguageCode>('en');
  const [italianSideBySide, setItalianSideBySide] = useState(true);

  const authEpochRef = useRef(0);
  const hasExplicitLocalLangRef = useRef(false);

  const clearCachedAuth = useCallback(async () => {
    authEpochRef.current += 1;
    await api.clearToken();
    await AsyncStorage.multiRemove([STORAGE_KEYS.USER, STORAGE_KEYS.ENTITLEMENTS]);
    setUser(null);
    setEntitlements(null);
  }, []);

  const persistSessionData = useCallback(
    async (nextUser: Customer | null, nextEntitlements: Entitlements | null) => {
      if (nextUser) {
        await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(nextUser));
        setUser(nextUser);
        if (!hasExplicitLocalLangRef.current && nextUser.locale) {
          hasExplicitLocalLangRef.current = true;
          setSelectedLang(nextUser.locale);
          await AsyncStorage.setItem(STORAGE_KEYS.SELECTED_LANG, nextUser.locale);
        }
      }
      if (nextEntitlements) {
        await AsyncStorage.setItem(STORAGE_KEYS.ENTITLEMENTS, JSON.stringify(nextEntitlements));
        setEntitlements(nextEntitlements);
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.ENTITLEMENTS);
        setEntitlements(null);
      }
    },
    [],
  );

  const hydrateLiveProfile = useCallback(
    async (epoch: number, timeoutMs = 15000): Promise<void> => {
      const [liveUser, liveEntitlements] = await Promise.all([
        authApi.fetchCurrentUser(timeoutMs),
        authApi.fetchEntitlements(timeoutMs).catch(() => null),
      ]);
      if (epoch !== authEpochRef.current || !api.getToken()) return;
      if (liveUser) {
        await persistSessionData(liveUser, liveEntitlements);
      }
    },
    [persistSessionData],
  );

  useEffect(() => {
    api.setUnauthorizedHandler(() => {
      void clearCachedAuth();
    });
    return () => {
      api.setUnauthorizedHandler(null);
    };
  }, [clearCachedAuth]);

  useEffect(() => {
    let mounted = true;
    const epoch = authEpochRef.current;

    void (async () => {
      try {
        const [token, cachedUserRaw, cachedEntRaw, onboardedRaw, guestRaw, savedLang, savedItalian] =
          await Promise.all([
            api.init(),
            AsyncStorage.getItem(STORAGE_KEYS.USER),
            AsyncStorage.getItem(STORAGE_KEYS.ENTITLEMENTS),
            AsyncStorage.getItem(STORAGE_KEYS.ONBOARDING_DONE),
            AsyncStorage.getItem(STORAGE_KEYS.GUEST_MODE),
            AsyncStorage.getItem(STORAGE_KEYS.SELECTED_LANG),
            AsyncStorage.getItem(STORAGE_KEYS.ITALIAN_SIDE),
          ]);

        if (!mounted || epoch !== authEpochRef.current) return;

        if (onboardedRaw === 'true') setOnboardingDone(true);
        if (guestRaw === 'true') {
          await AsyncStorage.removeItem(STORAGE_KEYS.GUEST_MODE);
        }
        setGuestMode(false);
        if (savedLang && VALID_LANG_CODES.has(savedLang as StudyLanguageCode)) {
          hasExplicitLocalLangRef.current = true;
          setSelectedLang(savedLang as StudyLanguageCode);
        }
        if (savedItalian !== null) {
          setItalianSideBySide(savedItalian === 'true');
        }

        if (token) {
          if (cachedUserRaw) {
            try {
              setUser(JSON.parse(cachedUserRaw) as Customer);
            } catch {}
          }
          if (cachedEntRaw) {
            try {
              setEntitlements(JSON.parse(cachedEntRaw) as Entitlements);
            } catch {}
          }

          // Background refresh with short startup timeout so offline launches stay responsive.
          void hydrateLiveProfile(epoch, 4000).catch((err) => {
            if (err instanceof ApiError && err.status === 401) {
              void clearCachedAuth();
            }
          });
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, [clearCachedAuth, hydrateLiveProfile]);

  const finalizeAuthenticatedSession = useCallback(
    async (initialUser: Customer | null): Promise<void> => {
      const epoch = ++authEpochRef.current;
      await AsyncStorage.removeItem(STORAGE_KEYS.GUEST_MODE);
      setGuestMode(false);

      if (initialUser) {
        await persistSessionData(initialUser, null);
      }

      try {
        await hydrateLiveProfile(epoch, 10000);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          throw err;
        }
        // Keep initialUser cached if secondary profile/entitlements fetch hiccups.
      }
    },
    [hydrateLiveProfile, persistSessionData],
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      try {
        const meta = await authApi.getAuthMeta();
        if (meta.captcha_required) {
          return {
            ok: false,
            error: 'Security verification is currently enabled on the server. Please try again later.',
            status: 400,
          };
        }

        const outcome = await authApi.loginWithToken(email, password);
        if (outcome.status === 'two_factor_required') {
          return {
            ok: false,
            twoFactorRequired: true,
            challengeToken: outcome.challengeToken,
            message: outcome.message || 'Enter the 6-digit code from your authenticator app.',
            status: 202,
          };
        }

        await finalizeAuthenticatedSession(outcome.user);
        return { ok: true };
      } catch (error: any) {
        const status = error instanceof ApiError ? error.status : 0;
        const message = error?.message || 'Sign in failed. Please try again.';
        return {
          ok: false,
          emailUnverified: status === 403,
          error:
            status === 403
              ? 'Your email address is not verified yet. Please open the verification link sent to your inbox.'
              : message,
          status,
        };
      }
    },
    [finalizeAuthenticatedSession],
  );

  const submit2FAChallenge = useCallback(
    async (challengeToken: string, code: string): Promise<AuthActionResult> => {
      try {
        const outcome = await authApi.completeTokenChallenge(challengeToken, code);
        if (outcome.status !== 'authenticated') {
          return { ok: false, error: 'Verification could not be completed.' };
        }
        await finalizeAuthenticatedSession(outcome.user);
        return { ok: true };
      } catch (error: any) {
        return {
          ok: false,
          error: error?.message || 'Invalid verification code.',
          status: error instanceof ApiError ? error.status : 0,
        };
      }
    },
    [finalizeAuthenticatedSession],
  );

  const register = useCallback(async (payload: RegisterPayload): Promise<AuthActionResult> => {
    try {
      const res = await authApi.register(payload);
      return { ok: true, message: res.message };
    } catch (error: any) {
      return {
        ok: false,
        error: error?.message || 'Registration failed. Please check your details.',
        status: error instanceof ApiError ? error.status : 0,
      };
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthActionResult> => {
    try {
      const msg = await authApi.forgotPassword(email);
      return { ok: true, message: msg };
    } catch (error: any) {
      return {
        ok: false,
        error: error?.message || 'Unable to request password reset.',
        status: error instanceof ApiError ? error.status : 0,
      };
    }
  }, []);

  const resendVerification = useCallback(async (): Promise<AuthActionResult> => {
    try {
      const msg = await authApi.resendVerification();
      return { ok: true, message: msg };
    } catch (error: any) {
      return {
        ok: false,
        error: error?.message || 'Could not resend verification email.',
        status: error instanceof ApiError ? error.status : 0,
      };
    }
  }, []);

  const enterGuestMode = useCallback(async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.GUEST_MODE, 'true');
    setGuestMode(true);
  }, []);

  const completeOnboarding = useCallback(
    async (options?: { asGuest?: boolean }) => {
      await AsyncStorage.setItem(STORAGE_KEYS.ONBOARDING_DONE, 'true');
      setOnboardingDone(true);
      if (options?.asGuest) {
        await enterGuestMode();
      }
    },
    [enterGuestMode],
  );

  /**
   * Revokes the session server-side first (`POST /api/v1/auth/logout`, still
   * authenticated by the active bearer token), then wipes it locally. The
   * network call is best effort, so an offline or already-expired session
   * still logs out on this device and never rejects.
   */
  const logout = useCallback(async () => {
    authEpochRef.current += 1;

    try {
      await authApi.logout();
    } catch {
      // Offline, expired or already revoked: clearing locally is still correct.
    } finally {
      try {
        await api.clearToken();
        await AsyncStorage.removeItem(STORAGE_KEYS.GUEST_MODE);
        setGuestMode(false);
        await clearCachedAuth();
      } catch {
        // Storage trouble must not trap the user in a half-logged-out state.
        setUser(null);
        setEntitlements(null);
        setGuestMode(false);
      }
    }
  }, [clearCachedAuth]);

  const refreshSession = useCallback(async () => {
    if (!api.getToken()) return;
    const epoch = authEpochRef.current;
    try {
      await hydrateLiveProfile(epoch, 12000);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await clearCachedAuth();
      }
    }
  }, [clearCachedAuth, hydrateLiveProfile]);

  const applyAccountProfile = useCallback(
    async (patch: Partial<Customer>) => {
      if (!user) return;
      const next: Customer = { ...user, ...patch };
      if (patch.first_name !== undefined || patch.last_name !== undefined) {
        next.name = `${next.first_name} ${next.last_name}`.trim() || next.name;
      }
      await persistSessionData(next, entitlements);
    },
    [entitlements, persistSessionData, user],
  );

  const updateStudyLanguage = useCallback(
    async (code: StudyLanguageCode) => {
      hasExplicitLocalLangRef.current = true;
      setSelectedLang(code);
      await AsyncStorage.setItem(STORAGE_KEYS.SELECTED_LANG, code);

      if (api.getToken() && user && isBackendLocale(code)) {
        try {
          const updated = await authApi.updateAccount({ locale: code });
          if (updated) {
            await persistSessionData(updated, entitlements);
          }
        } catch {
          // Local language choice stays active even if offline or backend rejects.
        }
      }
    },
    [entitlements, persistSessionData, user],
  );

  const setItalianSideBySidePref = useCallback(async (enabled: boolean) => {
    setItalianSideBySide(enabled);
    await AsyncStorage.setItem(STORAGE_KEYS.ITALIAN_SIDE, String(enabled));
  }, []);

  const isAuthenticated = Boolean(user);
  const isGuest = !isAuthenticated;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      entitlements,
      isAuthenticated,
      isGuest,
      isLoading,
      onboardingDone,
      guestMode,
      selectedLang,
      italianSideBySide,
      signIn,
      submit2FAChallenge,
      register,
      requestPasswordReset,
      resendVerification,
      logout,
      enterGuestMode,
      completeOnboarding,
      refreshSession,
      applyAccountProfile,
      updateStudyLanguage,
      setItalianSideBySidePref,
    }),
    [
      user,
      entitlements,
      isAuthenticated,
      isGuest,
      isLoading,
      onboardingDone,
      guestMode,
      selectedLang,
      italianSideBySide,
      signIn,
      submit2FAChallenge,
      register,
      requestPasswordReset,
      resendVerification,
      logout,
      enterGuestMode,
      completeOnboarding,
      refreshSession,
      applyAccountProfile,
      updateStudyLanguage,
      setItalianSideBySidePref,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
