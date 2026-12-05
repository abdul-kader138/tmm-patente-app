import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { cardShadow, getLedgerPalette } from '../../theme/ledger';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { RootStackParamList } from '../../navigation/types';
import { ApiError } from '../../api/client';
import { exportAccountData } from '../../api/accountApi';
import { AccountSubScreen, IoniconName } from './accountUi';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface MenuRowProps {
  title: string;
  subtitle: string;
  icon: IoniconName;
  iconColor: string;
  iconBackground: string;
  onPress: () => void;
  disabled?: boolean;
  last?: boolean;
  right?: React.ReactNode;
}

export const AccountSettingsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { isDark } = useTheme();
  const p = getLedgerPalette(isDark);
  const { user, refreshSession } = useAuth();
  const { showError, showInfo, showSuccess } = useToast();
  const [exporting, setExporting] = useState(false);

  // Keep the 2FA pill honest when returning from the security screen.
  useFocusEffect(
    useCallback(() => {
      void refreshSession();
    }, [refreshSession]),
  );

  const twoFactorOn = Boolean(user?.two_factor_enabled);

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const payload = await exportAccountData();
      const source = payload as { download_url?: unknown; url?: unknown };
      const directUrl =
        typeof source?.download_url === 'string'
          ? source.download_url
          : typeof source?.url === 'string'
            ? source.url
            : null;
      const message = directUrl ?? JSON.stringify(payload, null, 2);
      const result = await Share.share({
        title: 'TMM Patente - my data export',
        message: message.slice(0, 60000),
      });
      if (result.action === Share.dismissedAction) {
        showInfo('Your export is ready. Choose a destination next time to save it.');
      } else {
        showSuccess('Your data export is ready.', 'Export complete');
      }
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not prepare your export. Please try again.',
        'Export failed',
      );
    } finally {
      setExporting(false);
    }
  }, [exporting, showError, showInfo, showSuccess]);

  const menuRow = ({
    title,
    subtitle,
    icon,
    iconColor,
    iconBackground,
    onPress,
    disabled = false,
    last = false,
    right,
  }: MenuRowProps) => (
    <TouchableOpacity
      key={title}
      style={[
        styles.menuRow,
        {
          borderBottomColor: p.borderSoft,
          borderBottomWidth: last ? 0 : 1,
          opacity: disabled ? 0.6 : 1,
        },
      ]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.75}
      accessibilityRole={'button'}
      accessibilityLabel={title}
    >
      <View style={[styles.menuIcon, { backgroundColor: iconBackground }]}>
        <Ionicons name={icon} size={18} color={iconColor} />
      </View>
      <View style={styles.menuTextCol}>
        <Text style={[styles.menuTitle, { color: p.textMain }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.menuSubtitle, { color: p.textSecondary }]} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      {right ?? <Ionicons name={'chevron-forward'} size={16} color={p.textMuted} />}
    </TouchableOpacity>
  );

  return (
    <AccountSubScreen
      title={'Account & Security'}
      subtitle={'Profile, password and two-factor'}
      contentGap={16}
    >
      <Text style={[styles.groupHeading, { color: p.textMuted }]}>ACCOUNT & SECURITY</Text>
      <View
        style={[
          styles.menuGroup,
          { backgroundColor: p.surface, borderColor: p.border },
          cardShadow(2, isDark),
        ]}
      >
        {menuRow({
          title: 'Personal Information',
          subtitle: 'Update profile photo, name, email, phone & marketing preference',
          icon: 'person-outline',
          iconColor: p.signal,
          iconBackground: p.signalTint,
          onPress: () => navigation.navigate('PersonalInfo'),
        })}
        {menuRow({
          title: 'Security & 2FA',
          subtitle: 'Authenticator app (TOTP) & recovery codes',
          icon: 'shield-checkmark-outline',
          iconColor: p.signal,
          iconBackground: p.signalTint,
          onPress: () => navigation.navigate('TwoFactor'),
          right: (
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: twoFactorOn ? p.emeraldTint : p.surfaceElevated,
                  borderColor: twoFactorOn ? p.emerald : p.border,
                },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: twoFactorOn ? p.emerald : p.textMuted },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: twoFactorOn ? p.emerald : p.textMuted },
                ]}
              >
                {twoFactorOn ? 'ON' : 'OFF'}
              </Text>
            </View>
          ),
        })}
        {menuRow({
          title: 'Export Account Data (GDPR)',
          subtitle: exporting
            ? 'Preparing your JSON archive...'
            : 'Download JSON archive of your account & progress',
          icon: 'download-outline',
          iconColor: p.signal,
          iconBackground: p.signalTint,
          onPress: () => void handleExport(),
          disabled: exporting,
          right: exporting ? (
            <ActivityIndicator size={'small'} color={p.signal} />
          ) : (
            <Ionicons name={'share-outline'} size={17} color={p.textMuted} />
          ),
        })}
        {menuRow({
          title: 'Password & Account Deletion',
          subtitle: 'Change password or permanently delete account',
          icon: 'key-outline',
          iconColor: p.rose,
          iconBackground: p.roseTint,
          onPress: () => navigation.navigate('PasswordAndDelete'),
          last: true,
        })}
      </View>

      <Text style={[styles.footer, { color: p.textMuted }]}>
        {'TMM Bangla Patente · Version 1.0.0'}
      </Text>
    </AccountSubScreen>
  );
};

const styles = StyleSheet.create({
  groupHeading: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1.1, marginLeft: 4 },
  menuGroup: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  menuIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTextCol: { flex: 1, gap: 2 },
  menuTitle: { fontSize: 14, fontWeight: '700' },
  menuSubtitle: { fontSize: 11, fontWeight: '500', lineHeight: 15 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  footer: { textAlign: 'center', fontSize: 10.5, fontWeight: '500', marginTop: 4 },
});
