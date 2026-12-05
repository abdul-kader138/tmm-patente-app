import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SvgXml } from 'react-native-svg';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { cardShadow, getLedgerPalette } from '../../theme/ledger';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ApiError } from '../../api/client';
import {
  TwoFactorSetup,
  confirmTwoFactor,
  disableTwoFactor,
  regenerateRecoveryCodes,
  setupTwoFactor,
} from '../../api/accountApi';
import { AccountSubScreen, Field, LedgerButton } from './accountUi';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export const TwoFactorScreen: React.FC = () => {
  const { isDark } = useTheme();
  const p = getLedgerPalette(isDark);
  const { user, applyAccountProfile } = useAuth();
  const { showError, showInfo, showSuccess } = useToast();

  const twoFactorEnabled = Boolean(user?.two_factor_enabled);

  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [loading, setLoading] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [regeneratePassword, setRegeneratePassword] = useState('');
  const [showRegeneratePassword, setShowRegeneratePassword] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [showDisablePassword, setShowDisablePassword] = useState(false);

  const loadSetup = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    try {
      const next = await setupTwoFactor();
      setSetup(next);
      setCopiedSecret(false);
      setCode('');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not start the two-factor setup.',
        '2FA setup failed',
      );
    } finally {
      setLoading(false);
    }
  }, [loading, showError]);

  // Open straight into the QR step when 2FA is off at mount (reference flow).
  const autoSetupRef = useRef(false);
  useEffect(() => {
    if (autoSetupRef.current || !user || twoFactorEnabled) return;
    autoSetupRef.current = true;
    void loadSetup();
  }, [loadSetup, twoFactorEnabled, user]);

  const handleCopySecret = useCallback(async () => {
    if (!setup?.secret) return;
    await Clipboard.setStringAsync(setup.secret);
    setCopiedSecret(true);
  }, [setup?.secret]);

  const handleCopyCodes = useCallback(async () => {
    if (!recoveryCodes.length) return;
    await Clipboard.setStringAsync(recoveryCodes.join('\n'));
    setCodesCopied(true);
    showInfo('Backup codes copied to the clipboard.', 'Codes copied');
  }, [recoveryCodes, showInfo]);

  const handleConfirm = useCallback(async () => {
    if (!setup || busy) return;
    const clean = code.replace(/[^0-9]/g, '');
    if (clean.length < 6) {
      showError('Enter the 6-digit code from your authenticator app.', 'Invalid code');
      return;
    }
    setBusy(true);
    try {
      const result = await confirmTwoFactor(setup.secret, clean);
      setRecoveryCodes(result.recoveryCodes);
      setCode('');
      setSetup(null);
      setCodesCopied(false);
      await applyAccountProfile({ two_factor_enabled: true });
      showSuccess(result.message || 'Two-factor authentication is now enabled.', '2FA enabled');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not verify the code. Please try again.',
        'Verification failed',
      );
    } finally {
      setBusy(false);
    }
  }, [applyAccountProfile, busy, code, setup, showError, showSuccess]);

  const handleRegenerate = useCallback(async () => {
    if (busy) return;
    if (!regeneratePassword) {
      showError('Enter your account password to continue.', 'Password required');
      return;
    }
    setBusy(true);
    try {
      const result = await regenerateRecoveryCodes(regeneratePassword);
      setRecoveryCodes(result.recoveryCodes);
      setRegenerateOpen(false);
      setRegeneratePassword('');
      setCodesCopied(false);
      showSuccess(result.message || 'New backup codes generated.', 'Codes regenerated');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not regenerate the backup codes.',
        'Regenerate failed',
      );
    } finally {
      setBusy(false);
    }
  }, [busy, regeneratePassword, showError, showSuccess]);

  const handleDisable = useCallback(async () => {
    if (busy) return;
    if (!disablePassword) {
      showError('Enter your account password to continue.', 'Password required');
      return;
    }
    setBusy(true);
    try {
      const message = await disableTwoFactor(disablePassword);
      setDisableOpen(false);
      setDisablePassword('');
      setRecoveryCodes([]);
      setSetup(null);
      autoSetupRef.current = true;
      await applyAccountProfile({ two_factor_enabled: false });
      showSuccess(message, '2FA disabled');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not disable two-factor authentication.',
        'Disable failed',
      );
    } finally {
      setBusy(false);
    }
  }, [applyAccountProfile, busy, disablePassword, showError, showSuccess]);

  const qrSvg = setup?.qrCodeSvg?.trim() ?? '';
  const otpauthUri = setup
    ? 'otpauth://totp/TMM%20Patente:' +
      encodeURIComponent(user?.email ?? 'learner') +
      '?secret=' +
      encodeURIComponent(setup.secret) +
      '&issuer=TMM%20Patente'
    : '';

  return (
    <AccountSubScreen
      title={'Two-Factor Authentication'}
      subtitle={'TOTP authenticator & backup keys'}
      badgeLabel={twoFactorEnabled ? 'ENABLED' : 'OFF'}
      badgeColor={twoFactorEnabled ? p.emerald : p.textMuted}
      badgeBackground={twoFactorEnabled ? p.emeraldTint : p.surfaceElevated}
      badgeBorderColor={twoFactorEnabled ? p.emerald : p.border}
    >
      {!user ? (
        <View
          style={[
            styles.card,
            { backgroundColor: p.surface, borderColor: p.border },
            cardShadow(1, isDark),
          ]}
        >
          <Text style={[styles.cardTitle, { color: p.textMain }]}>Sign in required</Text>
          <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
            Two-factor settings are only available inside your account.
          </Text>
        </View>
      ) : twoFactorEnabled ? (
        <>
          <View
            style={[
              styles.activeCard,
              { backgroundColor: p.emeraldTint, borderColor: p.emerald },
            ]}
          >
            <View style={[styles.activeIcon, { backgroundColor: p.surface }]}>
              <Ionicons name={'shield-checkmark'} size={26} color={p.emerald} />
            </View>
            <Text style={[styles.activeTitle, { color: p.emerald }]}>2FA is active</Text>
            <Text style={[styles.activeBody, { color: p.emerald }]}>
              Every sign-in now needs a 6-digit code from your authenticator app.
            </Text>
          </View>

          {recoveryCodes.length ? (
            <View
              style={[
                styles.card,
                { backgroundColor: p.surface, borderColor: p.border },
                cardShadow(1, isDark),
              ]}
            >
              <View style={styles.recoveryHeader}>
                <View style={styles.cardHeaderText}>
                  <Text style={[styles.cardTitle, { color: p.textMain }]}>New backup codes</Text>
                  <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                    Each code works once. Store them away from this device.
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => void handleCopyCodes()}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole={'button'}
                  accessibilityLabel={'Copy backup codes'}
                >
                  <View style={styles.copyInline}>
                    <Ionicons
                      name={codesCopied ? 'checkmark' : 'copy-outline'}
                      size={13}
                      color={codesCopied ? p.emerald : p.signal}
                    />
                    <Text
                      style={[
                        styles.copyInlineText,
                        { color: codesCopied ? p.emerald : p.signal },
                      ]}
                    >
                      {codesCopied ? 'Copied' : 'Copy all'}
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
              <View style={styles.recoveryGrid}>
                {recoveryCodes.map((item, index) => (
                  <View
                    key={item + '-' + index}
                    style={[
                      styles.recoveryItem,
                      { backgroundColor: p.surfaceElevated, borderColor: p.border },
                    ]}
                  >
                    <Text
                      style={[styles.recoveryCode, { color: p.textMain, fontFamily: MONO }]}
                    >
                      {item}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <View
            style={[
              styles.card,
              { backgroundColor: p.surface, borderColor: p.border },
              cardShadow(1, isDark),
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={[styles.iconCircle, { backgroundColor: p.signalTint }]}>
                <Ionicons name={'refresh-outline'} size={18} color={p.signal} />
              </View>
              <View style={styles.cardHeaderText}>
                <Text style={[styles.cardTitle, { color: p.textMain }]}>Backup recovery codes</Text>
                <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                  Generate fresh codes if the old sheet is lost
                </Text>
              </View>
            </View>
            {!regenerateOpen ? (
              <TouchableOpacity
                style={[styles.secondaryAction, { borderColor: p.border }]}
                onPress={() => setRegenerateOpen(true)}
                activeOpacity={0.8}
                accessibilityRole={'button'}
                accessibilityLabel={'Generate new backup codes'}
              >
                <Ionicons name={'refresh-outline'} size={16} color={p.textSecondary} />
                <Text style={[styles.secondaryActionText, { color: p.textSecondary }]}>
                  Generate new backup codes
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.inlineForm}>
                <Field
                  label={'ACCOUNT PASSWORD'}
                  icon={'lock-closed-outline'}
                  value={regeneratePassword}
                  onChangeText={setRegeneratePassword}
                  placeholder={'Your current password'}
                  secure
                  secureVisible={showRegeneratePassword}
                  onToggleSecure={() => setShowRegeneratePassword((value) => !value)}
                  p={p}
                />
                <View style={styles.inlineActions}>
                  <TouchableOpacity
                    style={styles.inlineCancel}
                    onPress={() => {
                      setRegenerateOpen(false);
                      setRegeneratePassword('');
                    }}
                    accessibilityRole={'button'}
                    accessibilityLabel={'Cancel generating backup codes'}
                  >
                    <Text style={[styles.inlineCancelText, { color: p.textMuted }]}>Cancel</Text>
                  </TouchableOpacity>
                  <View style={styles.inlinePrimary}>
                    <LedgerButton
                      label={'Generate'}
                      loading={busy}
                      disabled={busy}
                      onPress={() => void handleRegenerate()}
                      p={p}
                    />
                  </View>
                </View>
              </View>
            )}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: p.dangerSurface, borderColor: p.dangerBorder },
              cardShadow(1, isDark),
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={[styles.iconCircle, { backgroundColor: p.roseTint }]}>
                <Ionicons name={'shield-outline'} size={18} color={p.rose} />
              </View>
              <View style={styles.cardHeaderText}>
                <Text style={[styles.cardTitle, { color: p.dangerText }]}>Disable 2FA</Text>
                <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                  Revert to password-only sign-in
                </Text>
              </View>
            </View>
            {!disableOpen ? (
              <TouchableOpacity
                style={styles.dangerLink}
                onPress={() => setDisableOpen(true)}
                activeOpacity={0.8}
                accessibilityRole={'button'}
                accessibilityLabel={'Turn off two-factor authentication'}
              >
                <Ionicons name={'shield-outline'} size={15} color={p.rose} />
                <Text style={[styles.dangerLinkText, { color: p.rose }]}>
                  Turn off two-factor authentication
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.inlineForm}>
                <View style={styles.warningTextRow}>
                  <Ionicons name={'alert-circle-outline'} size={14} color={p.rose} />
                  <Text style={[styles.warningText, { color: p.rose }]}>
                    Your account will be protected by the password only.
                  </Text>
                </View>
                <Field
                  label={'ACCOUNT PASSWORD'}
                  icon={'lock-closed-outline'}
                  value={disablePassword}
                  onChangeText={setDisablePassword}
                  placeholder={'Your current password'}
                  secure
                  secureVisible={showDisablePassword}
                  onToggleSecure={() => setShowDisablePassword((value) => !value)}
                  p={p}
                />
                <View style={styles.inlineActions}>
                  <TouchableOpacity
                    style={styles.inlineCancel}
                    onPress={() => {
                      setDisableOpen(false);
                      setDisablePassword('');
                    }}
                    accessibilityRole={'button'}
                    accessibilityLabel={'Cancel disabling two-factor'}
                  >
                    <Text style={[styles.inlineCancelText, { color: p.textMuted }]}>Cancel</Text>
                  </TouchableOpacity>
                  <View style={styles.inlinePrimary}>
                    <LedgerButton
                      label={'Disable'}
                      tone={'danger'}
                      loading={busy}
                      disabled={busy}
                      onPress={() => void handleDisable()}
                      p={p}
                    />
                  </View>
                </View>
              </View>
            )}
          </View>
        </>
      ) : (
        <>
          {loading && !setup ? (
            <View
              style={[
                styles.card,
                { backgroundColor: p.surface, borderColor: p.border },
                cardShadow(1, isDark),
              ]}
            >
              <View style={styles.loadingRow}>
                <ActivityIndicator size={'small'} color={p.signal} />
                <Text style={[styles.loadingText, { color: p.textMuted }]}>
                  Generating secure 2FA keys...
                </Text>
              </View>
            </View>
          ) : !setup ? (
            <View
              style={[
                styles.card,
                { backgroundColor: p.surface, borderColor: p.border },
                cardShadow(1, isDark),
              ]}
            >
              <View style={styles.cardHeader}>
                <View style={[styles.iconCircle, { backgroundColor: p.signalTint }]}>
                  <Ionicons name={'shield-checkmark-outline'} size={18} color={p.signal} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={[styles.cardTitle, { color: p.textMain }]}>
                    Add a second step
                  </Text>
                  <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                    Use Google Authenticator, Authy or 1Password
                  </Text>
                </View>
              </View>
              <Text style={[styles.bodyText, { color: p.textSecondary }]}>
                Two-factor authentication is off. Generate a QR code to start the setup.
              </Text>
              <LedgerButton
                label={'Generate QR code'}
                icon={'qr-code-outline'}
                loading={loading}
                disabled={loading}
                onPress={() => void loadSetup()}
                p={p}
              />
            </View>
          ) : (
            <>
              <View
                style={[
                  styles.card,
                  { backgroundColor: p.surface, borderColor: p.border },
                  cardShadow(2, isDark),
                ]}
              >
                <View style={styles.stepHeader}>
                  <View style={[styles.stepBadge, { backgroundColor: p.signalTint }]}>
                    <Text style={[styles.stepBadgeText, { color: p.signal }]}>STEP 1</Text>
                  </View>
                  <Text style={[styles.cardTitle, { color: p.textMain }]}>Scan the QR code</Text>
                </View>
                <Text style={[styles.bodyText, { color: p.textSecondary }]}>
                  Open your authenticator app and scan the code below.
                </Text>
                <View style={[styles.qrBox, { borderColor: p.border }]}>
                  {qrSvg.startsWith('<') ? (
                    <SvgXml xml={qrSvg} width={166} height={166} />
                  ) : (
                    <QRCode
                      value={otpauthUri}
                      size={166}
                      backgroundColor={'#FFFFFF'}
                      color={'#0F172A'}
                    />
                  )}
                </View>
                <TouchableOpacity
                  style={styles.inlineLink}
                  onPress={() => void loadSetup()}
                  disabled={loading}
                  activeOpacity={0.7}
                  accessibilityRole={'button'}
                  accessibilityLabel={'Refresh the QR code'}
                >
                  <Ionicons name={'refresh-outline'} size={14} color={p.signal} />
                  <Text style={[styles.inlineLinkText, { color: p.signal }]}>
                    {loading ? 'Refreshing...' : 'Refresh code'}
                  </Text>
                </TouchableOpacity>
                <View
                  style={[styles.secretBox, { backgroundColor: p.surfaceElevated, borderColor: p.border }]}
                >
                  <View style={styles.secretTextGroup}>
                    <Text style={[styles.secretLabel, { color: p.textMuted }]}>MANUAL SETUP KEY</Text>
                    <Text
                      style={[styles.secretValue, { color: p.textMain, fontFamily: MONO }]}
                      numberOfLines={1}
                      selectable
                    >
                      {setup.secret}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.copyBtn, { borderColor: p.border, backgroundColor: p.surface }]}
                    onPress={() => void handleCopySecret()}
                    activeOpacity={0.8}
                    accessibilityRole={'button'}
                    accessibilityLabel={'Copy the setup key'}
                  >
                    <Ionicons
                      name={copiedSecret ? 'checkmark' : 'copy-outline'}
                      size={13}
                      color={copiedSecret ? p.emerald : p.textSecondary}
                    />
                    <Text
                      style={[
                        styles.copyBtnText,
                        { color: copiedSecret ? p.emerald : p.textSecondary },
                      ]}
                    >
                      {copiedSecret ? 'Copied' : 'Copy'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View
                style={[
                  styles.card,
                  { backgroundColor: p.surface, borderColor: p.border },
                  cardShadow(1, isDark),
                ]}
              >
                <View style={styles.stepHeader}>
                  <View style={[styles.stepBadge, { backgroundColor: p.signalTint }]}>
                    <Text style={[styles.stepBadgeText, { color: p.signal }]}>STEP 2</Text>
                  </View>
                  <Text style={[styles.cardTitle, { color: p.textMain }]}>
                    Enter the 6-digit code
                  </Text>
                </View>
                <Text style={[styles.inputLabel, { color: p.textSecondary }]}>
                  VERIFICATION CODE
                </Text>
                <TextInput
                  value={code}
                  onChangeText={(value) => setCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder={'000000'}
                  placeholderTextColor={p.textMuted}
                  keyboardType={'number-pad'}
                  maxLength={6}
                  selectionColor={p.signal}
                  style={[
                    styles.totpInput,
                    {
                      backgroundColor: p.surface,
                      borderColor: p.border,
                      color: p.textMain,
                      fontFamily: MONO,
                    },
                  ]}
                />
                <LedgerButton
                  label={'Enable 2FA'}
                  icon={'shield-checkmark-outline'}
                  loading={busy}
                  disabled={busy}
                  onPress={() => void handleConfirm()}
                  p={p}
                />
              </View>
            </>
          )}
        </>
      )}
    </AccountSubScreen>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardHeaderText: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  cardSubtitle: { fontSize: 11, fontWeight: '500', marginTop: 2, lineHeight: 15 },
  iconCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  bodyText: { fontSize: 12, fontWeight: '500', lineHeight: 18 },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  stepBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  qrBox: {
    alignSelf: 'center',
    padding: 12,
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  inlineLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  inlineLinkText: { fontSize: 11, fontWeight: '800' },
  secretBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderRadius: 10,
  },
  secretTextGroup: { flex: 1, gap: 4 },
  secretLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  secretValue: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6 },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  copyBtnText: { fontSize: 10, fontWeight: '800' },
  inputLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  totpInput: {
    height: 52,
    borderWidth: 1,
    borderRadius: 10,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 8,
    paddingHorizontal: 12,
  },
  activeCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  activeIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  activeTitle: { fontSize: 17, fontWeight: '800' },
  activeBody: { fontSize: 12, fontWeight: '500', lineHeight: 17, textAlign: 'center' },
  recoveryHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  copyInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  copyInlineText: { fontSize: 10.5, fontWeight: '800' },
  recoveryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  recoveryItem: {
    flexBasis: '47%',
    flexGrow: 1,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  recoveryCode: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 42,
    borderWidth: 1,
    borderRadius: 10,
  },
  secondaryActionText: { fontSize: 12, fontWeight: '700' },
  inlineForm: { gap: 10 },
  inlineActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inlineCancel: { paddingHorizontal: 6, paddingVertical: 10 },
  inlineCancelText: { fontSize: 12, fontWeight: '700' },
  inlinePrimary: { flex: 1 },
  warningTextRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  warningText: { flex: 1, fontSize: 11, fontWeight: '600', lineHeight: 16 },
  dangerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  dangerLinkText: { fontSize: 12, fontWeight: '800' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 8 },
  loadingText: { fontSize: 12, fontWeight: '500' },
});
