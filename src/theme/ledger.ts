import type { ViewStyle } from 'react-native';

/**
 * "Precise Ledger" tokens replicated from the TMM Academy account screens.
 * Light values are copied 1:1 from the reference design system
 * (canvas #F8FAFC, signal #0E7490, 1px #E2E8F0 borders, white cards).
 * Dark values keep the same hierarchy so night mode stays legible.
 */
export interface LedgerPalette {
  canvas: string;
  surface: string;
  surfaceElevated: string;
  signal: string;
  signalTint: string;
  signalTintBorder: string;
  signalSoft: string;
  textMain: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderSoft: string;
  emerald: string;
  emeraldTint: string;
  amber: string;
  amberTint: string;
  rose: string;
  roseTint: string;
  dangerSurface: string;
  dangerBorder: string;
  dangerTint: string;
  dangerText: string;
  dangerButton: string;
  neutralTint: string;
  overlay: string;
  shadow: string;
}

export const ledgerLight: LedgerPalette = {
  canvas: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F5F9',
  signal: '#0E7490',
  signalTint: '#ECFEFF',
  signalTintBorder: '#A5F3FC',
  signalSoft: 'rgba(14, 116, 144, 0.08)',
  textMain: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E8F0',
  borderSoft: '#F1F5F9',
  emerald: '#059669',
  emeraldTint: '#ECFDF5',
  amber: '#D97706',
  amberTint: '#FFFBEB',
  rose: '#E11D48',
  roseTint: '#FFF1F2',
  dangerSurface: '#FFFBFB',
  dangerBorder: '#FEE2E2',
  dangerTint: '#FEF2F2',
  dangerText: '#991B1B',
  dangerButton: '#DC2626',
  neutralTint: '#F1F5F9',
  overlay: 'rgba(15, 23, 42, 0.65)',
  shadow: '#0F172A',
};

export const ledgerDark: LedgerPalette = {
  canvas: '#0B1220',
  surface: '#111C2E',
  surfaceElevated: '#1B2740',
  signal: '#22D3EE',
  signalTint: 'rgba(34, 211, 238, 0.12)',
  signalTintBorder: 'rgba(34, 211, 238, 0.38)',
  signalSoft: 'rgba(34, 211, 238, 0.10)',
  textMain: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#1E293B',
  borderSoft: '#16202F',
  emerald: '#34D399',
  emeraldTint: 'rgba(16, 185, 129, 0.14)',
  amber: '#FBBF24',
  amberTint: 'rgba(245, 158, 11, 0.14)',
  rose: '#FB7185',
  roseTint: 'rgba(244, 63, 94, 0.14)',
  dangerSurface: '#17101A',
  dangerBorder: '#4C1D24',
  dangerTint: '#2A151A',
  dangerText: '#FCA5A5',
  dangerButton: '#E11D48',
  neutralTint: '#1B2740',
  overlay: 'rgba(2, 6, 23, 0.75)',
  shadow: '#000000',
};

export const getLedgerPalette = (isDark: boolean): LedgerPalette =>
  isDark ? ledgerDark : ledgerLight;

/** Elevation recipe shared by cards, sheets and the developer credits modal. */
export const cardShadow = (level: 1 | 2 | 3 = 2, isDark = false): ViewStyle => {
  if (isDark) {
    return {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: level === 1 ? 1 : level === 2 ? 3 : 7 },
      shadowOpacity: 0.4,
      shadowRadius: level === 1 ? 3 : level === 2 ? 7 : 14,
      elevation: level === 1 ? 2 : level === 2 ? 4 : 8,
    };
  }
  return {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: level === 1 ? 1 : level === 2 ? 2 : 6 },
    shadowOpacity: level === 1 ? 0.04 : level === 2 ? 0.05 : 0.08,
    shadowRadius: level === 1 ? 2 : level === 2 ? 6 : 14,
    elevation: level === 1 ? 1 : level === 2 ? 2 : 5,
  };
};
