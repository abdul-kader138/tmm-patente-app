export type StudyLanguageCode = 'en' | 'bn' | 'pa' | 'hi' | 'ur' | 'it';
export type BackendLocale = 'en' | 'it' | 'bn';

export interface Customer {
  id: number;
  first_name: string;
  last_name: string;
  name: string;
  email: string;
  phone?: string | null;
  marketing_opt_in?: boolean;
  locale?: BackendLocale | null;
  email_verified: boolean;
  two_factor_enabled: boolean;
  avatar_url?: string | null;
  referral_code?: string | null;
  created_at: string;
}

export interface Entitlements {
  is_active: boolean;
  plan?: string | null;
  expires_at?: string | null;
  days_remaining?: number | null;
}

export interface AuthMeta {
  captcha_required: boolean;
  site_key?: string | null;
}

export interface LoginTokenPayload {
  email: string;
  password: string;
  device_fingerprint: string;
  token_name?: string | null;
  cf_turnstile_response?: string | null;
}

export interface LoginTokenResponse {
  token?: string;
  access_token?: string;
  plainTextToken?: string;
  user?: Customer;
  customer?: Customer;
  two_factor_required?: boolean;
  challenge_token?: string;
  message?: string;
}

export interface RegisterPayload {
  first_name: string;
  last_name: string;
  email: string;
  phone?: string | null;
  phone_country?: string | null;
  password: string;
  password_confirmation: string;
  marketing_opt_in?: boolean;
  consent: boolean;
  referral_code?: string | null;
}

export interface UpdateAccountPayload {
  first_name?: string;
  last_name?: string;
  phone?: string | null;
  marketing_opt_in?: boolean;
  email?: string;
  locale?: BackendLocale | null;
}

export type SignInOutcome =
  | {
      status: 'authenticated';
      token: string;
      user: Customer | null;
    }
  | {
      status: 'two_factor_required';
      challengeToken: string;
      message?: string;
    };
