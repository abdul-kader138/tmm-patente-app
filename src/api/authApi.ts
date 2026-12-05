import { api, ApiError } from './client';
import {
  AuthMeta,
  Customer,
  Entitlements,
  LoginTokenPayload,
  LoginTokenResponse,
  RegisterPayload,
  SignInOutcome,
  UpdateAccountPayload,
} from './types';
import { getDeviceFingerprint, getDeviceTokenName } from '../utils/deviceInfo';

export function extractBearerToken(raw: any): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate =
    raw.token ??
    raw.access_token ??
    raw.plainTextToken ??
    raw.data?.token ??
    raw.data?.access_token;
  return typeof candidate === 'string' && candidate.trim().length > 0 ? candidate.trim() : null;
}

export function normalizeCustomer(raw: any): Customer | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw.customer ?? raw.user ?? (raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data : raw);
  if (!src || typeof src !== 'object' || (src.id == null && !src.email)) return null;

  const firstName = String(src.first_name ?? '');
  const lastName = String(src.last_name ?? '');
  const fullName =
    (typeof src.name === 'string' && src.name.trim()) ||
    `${firstName} ${lastName}`.trim() ||
    (typeof src.email === 'string' ? src.email.split('@')[0] : 'Learner');

  return {
    id: Number(src.id ?? 0),
    first_name: firstName,
    last_name: lastName,
    name: fullName,
    email: String(src.email ?? ''),
    phone: src.phone ?? null,
    marketing_opt_in: Boolean(src.marketing_opt_in),
    locale: src.locale === 'en' || src.locale === 'it' || src.locale === 'bn' ? src.locale : null,
    email_verified: Boolean(src.email_verified ?? src.email_verified_at),
    two_factor_enabled: Boolean(src.two_factor_enabled),
    avatar_url: src.avatar_url ?? null,
    referral_code: src.referral_code ?? null,
    created_at: String(src.created_at ?? ''),
  };
}

export function normalizeEntitlements(raw: any): Entitlements | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw.entitlement ?? raw.data ?? raw;
  if (!src || typeof src !== 'object') return null;

  const expiresAt: string | null = src.expires_at ?? src.ends_at ?? src.valid_until ?? null;
  const isActive = Boolean(
    src.is_active ??
      src.active ??
      src.has_premium ??
      src.has_access ??
      src.status === 'active',
  );

  let daysRemaining: number | null =
    typeof src.days_remaining === 'number' ? src.days_remaining : null;
  if (daysRemaining === null && expiresAt) {
    const diffMs = Date.parse(expiresAt) - Date.now();
    if (!Number.isNaN(diffMs)) {
      daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    }
  }

  return {
    is_active: isActive,
    plan: src.plan ?? src.plan_name ?? null,
    expires_at: expiresAt,
    days_remaining: daysRemaining,
  };
}

export const authApi = {
  async getAuthMeta(): Promise<AuthMeta> {
    try {
      const data = await api.get<AuthMeta>('/api/v1/auth/meta', { timeoutMs: 8000 });
      return {
        captcha_required: Boolean(data?.captcha_required),
        site_key: data?.site_key ?? null,
      };
    } catch {
      return { captcha_required: false, site_key: null };
    }
  },

  async loginWithToken(
    email: string,
    password: string,
    cfTurnstileResponse?: string | null,
  ): Promise<SignInOutcome> {
    const deviceFingerprint = await getDeviceFingerprint();
    const payload: LoginTokenPayload = {
      email: email.trim(),
      password,
      device_fingerprint: deviceFingerprint,
      token_name: getDeviceTokenName(),
      ...(cfTurnstileResponse ? { cf_turnstile_response: cfTurnstileResponse } : {}),
    };

    const res = await api.request<LoginTokenResponse>('/api/v1/auth/token', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (res.status === 202 || res.data?.two_factor_required) {
      if (!res.data?.challenge_token) {
        throw new ApiError('Two-factor challenge token missing from server response.', res.status);
      }
      return {
        status: 'two_factor_required',
        challengeToken: res.data.challenge_token,
        message: res.data.message,
      };
    }

    const token = extractBearerToken(res.data);
    if (!token) {
      throw new ApiError('Authentication succeeded without a bearer token.', res.status);
    }

    await api.setToken(token);
    return {
      status: 'authenticated',
      token,
      user: normalizeCustomer(res.data),
    };
  },

  async completeTokenChallenge(challengeToken: string, code: string): Promise<SignInOutcome> {
    const res = await api.request<LoginTokenResponse>('/api/v1/auth/token/challenge', {
      method: 'POST',
      body: JSON.stringify({
        challenge_token: challengeToken,
        code: code.trim(),
      }),
    });

    const token = extractBearerToken(res.data);
    if (!token) {
      throw new ApiError('Two-factor verification succeeded without a bearer token.', res.status);
    }

    await api.setToken(token);
    return {
      status: 'authenticated',
      token,
      user: normalizeCustomer(res.data),
    };
  },

  async register(payload: RegisterPayload): Promise<{ customer: Customer | null; message: string }> {
    const res = await api.post<any>('/api/v1/auth/register', payload);
    return {
      customer: normalizeCustomer(res),
      message:
        res?.message ||
        'Account created! Please check your email and click the verification link before signing in.',
    };
  },

  async forgotPassword(email: string): Promise<string> {
    const res = await api.post<{ message?: string }>('/api/v1/auth/forgot-password', {
      email: email.trim(),
    });
    return res?.message || 'If that email address is registered, a password reset link has been sent.';
  },

  async resendVerification(): Promise<string> {
    const res = await api.post<{ message?: string }>('/api/v1/auth/email/verification-notification');
    return res?.message || 'Verification email sent.';
  },

  async googleSignIn(accessToken: string, remember = true): Promise<Customer | null> {
    const deviceFingerprint = await getDeviceFingerprint();
    const res = await api.post<any>('/api/v1/auth/google', {
      access_token: accessToken,
      remember,
      device_fingerprint: deviceFingerprint,
    });
    const token = extractBearerToken(res);
    if (token) {
      await api.setToken(token);
    }
    return normalizeCustomer(res);
  },

  async fetchCurrentUser(timeoutMs = 15000): Promise<Customer | null> {
    try {
      const data = await api.get<any>('/api/v1/user', { timeoutMs });
      return normalizeCustomer(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        const accountData = await api.get<any>('/api/v1/account', { timeoutMs });
        return normalizeCustomer(accountData);
      }
      throw error;
    }
  },

  async fetchEntitlements(timeoutMs = 10000): Promise<Entitlements | null> {
    try {
      const data = await api.get<any>('/api/v1/account/entitlements', { timeoutMs });
      return normalizeEntitlements(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  },

  async updateAccount(patch: UpdateAccountPayload): Promise<Customer | null> {
    const data = await api.put<any>('/api/v1/account', patch);
    return normalizeCustomer(data);
  },

  /**
   * Revokes the session on the server: `POST /api/v1/auth/logout` with the
   * active bearer token. The token is intentionally left in place so the
   * request can authenticate; the caller clears local storage afterwards.
   * Throws on failure so the caller decides how forgiving to be.
   */
  async logout(timeoutMs = 8000): Promise<void> {
    const token = await api.ensureToken();
    if (!token) return;

    await api.post('/api/v1/auth/logout', undefined, {
      skipUnauthorizedHandler: true,
      timeoutMs,
    });
  },
};
