import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const DEVICE_FINGERPRINT_KEY = '@tmm_patente_device_fingerprint';

/**
 * Generates and persists a stable per-install device fingerprint string (<= 255 chars)
 * required by POST /api/v1/auth/token.
 */
export async function getDeviceFingerprint(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(DEVICE_FINGERPRINT_KEY);
    if (existing && existing.length > 0 && existing.length <= 255) {
      return existing;
    }
    const randomPart = Math.random().toString(36).slice(2, 12);
    const timePart = Date.now().toString(36);
    const created = `tmm-patente-${Platform.OS}-${timePart}-${randomPart}`.slice(0, 255);
    await AsyncStorage.setItem(DEVICE_FINGERPRINT_KEY, created);
    return created;
  } catch {
    return `tmm-patente-${Platform.OS}-fallback`;
  }
}

/**
 * Human-readable token identifier passed as token_name on mobile login.
 */
export function getDeviceTokenName(): string {
  if (Platform.OS === 'ios') return 'ios-patente-app';
  if (Platform.OS === 'android') return 'android-patente-app';
  return 'web-patente-app';
}
