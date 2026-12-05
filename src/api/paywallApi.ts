import { api, ApiError, isMissingEndpointError } from './client';

/* -------------------------------------------------------------------------- */
/*  Plans                                                                     */
/* -------------------------------------------------------------------------- */

export interface SubscriptionPlan {
  /** Internal id used by the design (monthly / six_months / until_pass). */
  id: string;
  /** Store product id (Play / App Store) when the backend publishes one. */
  sku: string | null;
  title: string;
  price: string;
  subtitle: string;
  isBest: boolean;
}

export interface PaywallPlans {
  plans: SubscriptionPlan[];
  /** True when the payload is the design snapshot because the endpoint is missing. */
  pending: boolean;
}

/** Store ids used until the backend publishes its own product ids. */
export const DEFAULT_PLAN_SKUS: Record<string, string> = {
  monthly: 'tmm_patente_monthly',
  six_months: 'tmm_patente_six_months',
  until_pass: 'tmm_patente_lifetime',
};

const PLAN_PATHS = [
  '/api/v1/subscriptions/plans',
  '/api/v1/plans',
  '/api/v1/paywall/plans',
  '/api/v1/iap/products',
  '/api/v1/account/plans',
];

/* -------------------------------------------------------------------------- */
/*  Purchase verification                                                     */
/* -------------------------------------------------------------------------- */

export interface PurchaseReceipt {
  platform: 'ios' | 'android';
  productId: string;
  transactionId: string | null;
  purchaseToken: string | null;
}

export interface PurchaseVerdict {
  /** The backend confirmed the entitlement. */
  granted: boolean;
  /** The store charged the user, but the verification route is not published yet. */
  pending: boolean;
  plan: string | null;
  expiresAt: string | null;
  message: string | null;
}

const VERIFY_PATHS = [
  '/api/v1/iap/verify',
  '/api/v1/purchases/verify',
  '/api/v1/subscriptions/verify',
  '/api/v1/account/purchases/verify',
];

const RESTORE_PATHS = [
  '/api/v1/iap/restore',
  '/api/v1/account/purchases/restore',
  '/api/v1/purchases/restore',
];

/* -------------------------------------------------------------------------- */
/*  Transport helpers                                                         */
/* -------------------------------------------------------------------------- */

async function getFirstAvailable(paths: string[], timeoutMs = 10000): Promise<any> {
  let lastError: unknown = null;
  for (const path of paths) {
    try {
      return await api.get<any>(path, { timeoutMs });
    } catch (error) {
      lastError = error;
      if (!isMissingEndpointError(error)) throw error;
    }
  }
  throw lastError ?? new ApiError('Subscription plans are not available yet.', 404);
}

async function postFirstAvailable(
  paths: string[],
  body: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<any> {
  let lastError: unknown = null;
  for (const path of paths) {
    try {
      return await api.post<any>(path, body, { timeoutMs });
    } catch (error) {
      lastError = error;
      if (!isMissingEndpointError(error)) throw error;
    }
  }
  throw lastError ?? new ApiError('Purchase verification is not available yet.', 404);
}

/* -------------------------------------------------------------------------- */
/*  Normalisers                                                               */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null;
}

function pickText(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

function pickBool(...values: unknown[]): boolean | null {
  for (const value of values) {
    if (typeof value === 'boolean') return value;
    if (value === 1 || value === '1' || value === 'true') return true;
    if (value === 0 || value === '0' || value === 'false') return false;
  }
  return null;
}

function formatAmount(value: unknown, currency: string | null): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  // Backends either send cents (499) or a decimal amount (4.99).
  const amount = Number.isInteger(value) && value >= 100 ? value / 100 : value;
  const symbol = currency === 'EUR' ? '€' : currency ? currency + ' ' : '';
  return symbol + amount.toFixed(2);
}

function periodNote(raw: Record<string, any>): string {
  const text = pickText(raw.subtitle, raw.price_note, raw.note, raw.period_label, raw.period);
  if (text) return text;
  const interval = (pickText(raw.interval, raw.billing_interval, raw.recurrence) ?? '').toLowerCase();
  if (interval.includes('year') || interval.includes('annual')) return 'billed yearly';
  if (interval.includes('month')) return 'billed monthly';
  if (pickText(raw.type, raw.kind) === 'one_time') return 'one-time';
  return '';
}

function normalizePlan(raw: unknown, index: number): SubscriptionPlan | null {
  if (!isRecord(raw)) return null;
  const id = pickText(raw.id, raw.slug, raw.code, raw.key, raw.plan) ?? 'plan_' + index;
  const currency = pickText(raw.currency, raw.currency_code);
  const price =
    pickText(raw.price_label, raw.price_text, raw.display_price, raw.formatted_price) ??
    formatAmount(raw.price ?? raw.amount ?? raw.unit_amount, currency);
  const title = pickText(raw.title, raw.name, raw.label, raw.plan_name);
  if (!title || !price) return null;

  return {
    id,
    sku: pickText(
      raw.sku,
      raw.product_id,
      raw.store_product_id,
      raw.google_product_id,
      raw.apple_product_id,
      raw.price_id,
    ),
    title,
    price,
    subtitle: periodNote(raw),
    isBest: pickBool(raw.is_best, raw.best, raw.recommended, raw.highlight, raw.popular) === true,
  };
}

function normalizeVerdict(raw: unknown): PurchaseVerdict {
  const record = isRecord(raw) ? raw : {};
  const source = [record.data, record.entitlement, record.subscription, record.account, record].find(
    isRecord,
  ) ?? {};

  return {
    granted:
      pickBool(source.granted, source.active, source.is_active, record.granted, record.success) === true,
    pending: pickBool(record.pending, record.queued, source.pending) === true,
    plan: pickText(source.plan, source.plan_name, record.plan),
    expiresAt: pickText(source.expires_at, source.ends_at, source.valid_until, record.expires_at),
    message: pickText(record.message, source.message),
  };
}

/* -------------------------------------------------------------------------- */
/*  Public API                                                                */
/* -------------------------------------------------------------------------- */

/** Loads the paywall plans; throws a 404-class error when the route is still unpublished. */
export async function fetchPaywallPlans(timeoutMs = 10000): Promise<PaywallPlans> {
  const raw = await getFirstAvailable(PLAN_PATHS, timeoutMs);
  const list = Array.isArray(raw)
    ? raw
    : isRecord(raw)
      ? (raw.plans ?? raw.data ?? raw.items ?? raw.products ?? raw.subscriptions)
      : null;

  const plans = (Array.isArray(list) ? list : [])
    .map((item, index) => normalizePlan(item, index))
    .filter((plan): plan is SubscriptionPlan => plan !== null);

  if (plans.length === 0) throw new ApiError('Subscription plans are not available yet.', 404);

  return { plans, pending: false };
}

/**
 * Sends the store receipt to the backend. A missing endpoint is not an error: the
 * purchase is kept and reported as pending so the UI can explain the state.
 */
export async function verifyStorePurchase(receipt: PurchaseReceipt): Promise<PurchaseVerdict> {
  const body = {
    platform: receipt.platform,
    product_id: receipt.productId,
    transaction_id: receipt.transactionId,
    purchase_token: receipt.purchaseToken,
    receipt: receipt.purchaseToken,
  };

  try {
    return normalizeVerdict(await postFirstAvailable(VERIFY_PATHS, body));
  } catch (error) {
    if (isMissingEndpointError(error)) {
      return { granted: false, pending: true, plan: null, expiresAt: null, message: null };
    }
    throw error;
  }
}

/** Re-sends every restored store purchase so the backend can re-grant the entitlement. */
export async function restorePurchasesOnServer(purchases: PurchaseReceipt[]): Promise<PurchaseVerdict> {
  if (purchases.length === 0) {
    return { granted: false, pending: false, plan: null, expiresAt: null, message: null };
  }

  const body = {
    platform: purchases[0].platform,
    purchases: purchases.map((item) => ({
      platform: item.platform,
      product_id: item.productId,
      transaction_id: item.transactionId,
      purchase_token: item.purchaseToken,
    })),
  };

  try {
    return normalizeVerdict(await postFirstAvailable(RESTORE_PATHS, body));
  } catch (error) {
    if (isMissingEndpointError(error)) {
      return { granted: false, pending: true, plan: null, expiresAt: null, message: null };
    }
    throw error;
  }
}
