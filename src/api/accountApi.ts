import { api, ApiError, UploadFile } from './client';
import { normalizeCustomer } from './authApi';
import { Customer } from './types';

/** `GET /api/v1/account` returns the same customer shape as `/api/v1/user`. */
export type AccountProfile = Customer;

export interface AccountUpdatePayload {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string | null;
  marketing_opt_in?: boolean;
  locale?: 'en' | 'it' | 'bn' | null;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface TwoFactorSetup {
  secret: string;
  /** Raw `<svg>` document returned by the backend, ready for `SvgXml`. */
  qrCodeSvg: string | null;
  qrCodeUrl: string | null;
}

export interface TwoFactorCodes {
  recoveryCodes: string[];
  message: string;
}

const PROFILE_PATH = '/api/v1/account';
const AVATAR_PATH = '/api/v1/account/avatar';
const PASSWORD_PATH = '/api/v1/account/password';
const EXPORT_PATH = '/api/v1/account/export';
const TWO_FACTOR_PATH = '/api/v1/account/two-factor';

function unwrap(raw: any): any {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'data' in raw) {
    const inner = (raw as { data?: unknown }).data;
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) return inner;
  }
  return raw;
}

function readMessage(raw: any): string {
  const source = unwrap(raw);
  return typeof source?.message === 'string' ? source.message : '';
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function readCodes(raw: any): string[] {
  const source = unwrap(raw);
  const candidate = source?.recovery_codes ?? source?.codes ?? source?.recoveryCodes;
  if (!Array.isArray(candidate)) return [];
  return candidate.filter((code): code is string => typeof code === 'string' && code.trim().length > 0);
}

function profileOrFallback(raw: any): Promise<AccountProfile> {
  const customer = normalizeCustomer(raw);
  return customer ? Promise.resolve(customer) : getAccountProfile();
}

/** Builds the multipart file part from a picker URI (`file://.../Name.jpg`). */
function avatarFile(uri: string): UploadFile {
  const clean = uri.split('?')[0];
  const name = clean.split('/').pop() || 'avatar-' + Date.now() + '.jpg';
  const ext = (name.split('.').pop() || 'jpg').toLowerCase();
  const type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return { uri, name, type };
}

/** Current customer profile (`GET /api/v1/account`). */
export async function getAccountProfile(timeoutMs = 12000): Promise<AccountProfile> {
  const raw = await api.get<any>(PROFILE_PATH, { timeoutMs });
  const customer = normalizeCustomer(raw);
  if (!customer) {
    throw new ApiError('Your profile could not be loaded. Please try again.', 500);
  }
  return customer;
}

/** `PUT /api/v1/account` - only the provided keys are sent. */
export async function updateAccountProfile(
  payload: AccountUpdatePayload,
  timeoutMs = 15000,
): Promise<AccountProfile> {
  const body: Record<string, unknown> = {};
  if (payload.first_name !== undefined) body.first_name = payload.first_name.trim();
  if (payload.last_name !== undefined) body.last_name = payload.last_name.trim();
  if (payload.email !== undefined) body.email = payload.email.trim();
  if (payload.phone !== undefined) body.phone = payload.phone?.trim() || null;
  if (payload.locale !== undefined) body.locale = payload.locale;
  if (payload.marketing_opt_in !== undefined) body.marketing_opt_in = payload.marketing_opt_in;

  if (Object.keys(body).length === 0) return getAccountProfile(timeoutMs);

  const raw = await api.put<any>(PROFILE_PATH, body, { timeoutMs });
  return profileOrFallback(raw);
}

/** `POST /api/v1/account/avatar` (multipart, field `avatar`, max 5 MB). */
export async function uploadAvatar(fileUri: string, timeoutMs = 30000): Promise<AccountProfile> {
  const raw = await api.postForm<any>(AVATAR_PATH, { avatar: avatarFile(fileUri) }, { timeoutMs });
  return profileOrFallback(raw);
}

/** `DELETE /api/v1/account/avatar`. */
export async function removeAvatar(timeoutMs = 15000): Promise<AccountProfile> {
  const raw = await api.delete<any>(AVATAR_PATH, undefined, { timeoutMs });
  return profileOrFallback(raw);
}

/** `PUT /api/v1/account/password`. */
export async function changePassword(
  payload: ChangePasswordPayload,
  timeoutMs = 15000,
): Promise<string> {
  const raw = await api.put<any>(
    PASSWORD_PATH,
    {
      current_password: payload.currentPassword,
      password: payload.newPassword,
      password_confirmation: payload.newPassword,
    },
    { timeoutMs },
  );
  return readMessage(raw) || 'Password updated.';
}

/** `GET /api/v1/account/export` - the full GDPR payload (customer + profiles). */
export async function exportAccountData(timeoutMs = 30000): Promise<unknown> {
  const raw = await api.get<any>(EXPORT_PATH, { timeoutMs });
  const source = unwrap(raw);
  return source ?? {};
}

/** `DELETE /api/v1/account` - anonymises the account; the password is required. */
export async function deleteAccount(password: string, timeoutMs = 15000): Promise<string> {
  const raw = await api.delete<any>(PROFILE_PATH, { password }, { timeoutMs });
  return readMessage(raw) || 'Your account has been deleted.';
}

/** `POST /api/v1/account/two-factor/setup` - candidate secret + QR svg. */
export async function setupTwoFactor(timeoutMs = 15000): Promise<TwoFactorSetup> {
  const raw = unwrap(await api.post<any>(TWO_FACTOR_PATH + '/setup', undefined, { timeoutMs }));
  const secret = readString(raw?.secret);
  if (!secret) {
    throw new ApiError('Two-factor setup did not return a secret. Please try again.', 500);
  }
  return {
    secret,
    qrCodeSvg: readString(raw?.qr_code_svg),
    qrCodeUrl: readString(raw?.qr_code_url) ?? readString(raw?.qr_url),
  };
}

/** `POST /api/v1/account/two-factor/confirm` - enables 2FA and returns recovery codes. */
export async function confirmTwoFactor(secret: string, code: string, timeoutMs = 15000): Promise<TwoFactorCodes> {
  const raw = await api.post<any>(
    TWO_FACTOR_PATH + '/confirm',
    { secret: secret.trim(), code: code.trim() },
    { timeoutMs },
  );
  return {
    recoveryCodes: readCodes(raw),
    message: readMessage(raw) || 'Two-factor authentication enabled.',
  };
}

/** `POST /api/v1/account/two-factor/recovery-codes` - needs the account password. */
export async function regenerateRecoveryCodes(password: string, timeoutMs = 15000): Promise<TwoFactorCodes> {
  const raw = await api.post<any>(
    TWO_FACTOR_PATH + '/recovery-codes',
    { password },
    { timeoutMs },
  );
  return {
    recoveryCodes: readCodes(raw),
    message: readMessage(raw) || 'New recovery codes generated.',
  };
}

/** `DELETE /api/v1/account/two-factor` - needs the account password. */
export async function disableTwoFactor(password: string, timeoutMs = 15000): Promise<string> {
  const raw = await api.delete<any>(TWO_FACTOR_PATH, { password }, { timeoutMs });
  return readMessage(raw) || 'Two-factor authentication disabled.';
}
