import Constants from 'expo-constants';
import type { Purchase } from 'expo-iap';

/* -------------------------------------------------------------------------- */
/*  Store bridge (expo-iap)                                                   */
/* -------------------------------------------------------------------------- */

export interface StoreProductInfo {
  id: string;
  title: string;
  displayPrice: string;
  currency: string | null;
}

export interface StoreProductsResult {
  /** The native billing client is reachable on this build. */
  available: boolean;
  products: Record<string, StoreProductInfo>;
  reason: string | null;
}

export type StorePurchaseOutcome =
  | { status: 'purchased'; purchase: Purchase }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

export interface StoreRestoreResult {
  available: boolean;
  purchases: Purchase[];
  reason: string | null;
}

type IapModule = typeof import('expo-iap');

const INIT_TIMEOUT_MS = 10000;
const FETCH_TIMEOUT_MS = 12000;
const RESTORE_TIMEOUT_MS = 15000;

let modulePromise: Promise<IapModule | null> | null = null;
let unavailableReason: string | null = null;

function isExpoGo(): boolean {
  try {
    return Constants.appOwnership === 'expo';
  } catch {
    return false;
  }
}

function describeError(error: unknown): string {
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  return 'The store request failed.';
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Loads the native store module once and keeps the billing client connected.
 * Expo Go (and any build without the native module linked) resolves to `null` instead
 * of throwing, so the paywall can explain the situation without crashing.
 */
async function loadStore(): Promise<IapModule | null> {
  if (!modulePromise) {
    modulePromise = (async () => {
      try {
        const module = await import('expo-iap');
        await withTimeout(module.initConnection(), INIT_TIMEOUT_MS, 'The store took too long to connect.');
        unavailableReason = null;
        return module;
      } catch (error) {
        unavailableReason = isExpoGo()
          ? 'In-app purchases need the Play Store / App Store build - Expo Go cannot open the store.'
          : describeError(error);
        return null;
      }
    })();
  }
  return modulePromise;
}

export function storeUnavailableReason(): string | null {
  return unavailableReason;
}

/** Fetches the store products (localised prices) for the given product ids. */
export async function fetchStoreProducts(skus: string[]): Promise<StoreProductsResult> {
  const module = await loadStore();
  if (!module) return { available: false, products: {}, reason: unavailableReason };

  const ids = Array.from(new Set(skus.filter((sku) => Boolean(sku))));
  if (ids.length === 0) return { available: true, products: {}, reason: null };

  try {
    const fetched = await withTimeout(
      module.fetchProducts({ skus: ids, type: 'subs' }),
      FETCH_TIMEOUT_MS,
      'The store did not return the products in time.',
    );

    const products: Record<string, StoreProductInfo> = {};
    for (const item of fetched ?? []) {
      const id = typeof item?.id === 'string' ? item.id : null;
      if (!id) continue;
      products[id] = {
        id,
        title: item.title || id,
        displayPrice: item.displayPrice || '',
        currency: typeof item.currency === 'string' ? item.currency : null,
      };
    }

    return { available: true, products, reason: null };
  } catch (error) {
    return { available: true, products: {}, reason: describeError(error) };
  }
}

/** Opens the store sheet for one subscription product. */
export async function buySubscription(sku: string): Promise<StorePurchaseOutcome> {
  const module = await loadStore();
  if (!module) return { status: 'failed', message: unavailableReason ?? 'The store is not available.' };

  try {
    const result = await module.requestPurchase({
      request: { google: { skus: [sku] }, apple: { sku } },
      type: 'subs',
    });
    const purchase = Array.isArray(result) ? result[0] : result;
    if (!purchase) return { status: 'cancelled' };
    return { status: 'purchased', purchase };
  } catch (error) {
    const message = describeError(error);
    const code = String((error as { code?: unknown } | null)?.code ?? '');
    if (/cancel/i.test(message) || /cancel/i.test(code)) return { status: 'cancelled' };
    return { status: 'failed', message };
  }
}

/** Finalises a completed purchase so the store stops replaying it. */
export async function finishStorePurchase(purchase: Purchase): Promise<void> {
  const module = await loadStore();
  if (!module) return;
  try {
    await module.finishTransaction({ purchase, isConsumable: false });
  } catch {
    // The store retries unfinished transactions on the next connection.
  }
}

/** Replays the store purchase history for this account. */
export async function restoreStorePurchases(): Promise<StoreRestoreResult> {
  const module = await loadStore();
  if (!module) return { available: false, purchases: [], reason: unavailableReason };

  try {
    await withTimeout(module.restorePurchases(), RESTORE_TIMEOUT_MS, 'The store restore timed out.');
    const purchases = await withTimeout(
      module.getAvailablePurchases(),
      RESTORE_TIMEOUT_MS,
      'Reading the purchased items timed out.',
    );

    return {
      available: true,
      purchases: (purchases ?? []).filter(
        (item) => Boolean(item.productId) && item.purchaseState !== 'pending',
      ),
      reason: null,
    };
  } catch (error) {
    return { available: true, purchases: [], reason: describeError(error) };
  }
}
