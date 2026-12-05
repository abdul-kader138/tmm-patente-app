import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import { SvgXml } from 'react-native-svg';
import QRCode from 'react-native-qrcode-svg';
import { PhoneInputField } from '../../components/PhoneInputField';
import { useTheme } from '../../theme/ThemeContext';
import { LedgerPalette, cardShadow, getLedgerPalette } from '../../theme/ledger';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { RootStackParamList } from '../../navigation/types';
import { ApiError } from '../../api/client';
import { useApiResource } from '../../hooks/useApiResource';
import {
  AccountProfile,
  TwoFactorSetup,
  changePassword,
  confirmTwoFactor,
  deleteAccount,
  disableTwoFactor,
  exportAccountData,
  getAccountProfile,
  regenerateRecoveryCodes,
  removeAvatar,
  setupTwoFactor,
  updateAccountProfile,
  uploadAvatar,
} from '../../api/accountApi';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

/* -------------------------------------------------------------------------- */
/* Building blocks                                                            */
/* -------------------------------------------------------------------------- */

interface FieldProps {
  label: string;
  icon: IoniconName;
  value: string;
  onChangeText: (value: string) => void;
  p: LedgerPalette;
  placeholder?: string;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  secure?: boolean;
  secureVisible?: boolean;
  onToggleSecure?: () => void;
  maxLength?: number;
}

const Field: React.FC<FieldProps> = ({
  label,
  icon,
  value,
  onChangeText,
  p,
  placeholder,
  keyboardType,
  autoCapitalize,
  secure = false,
  secureVisible = false,
  onToggleSecure,
  maxLength,
}) => (
  <View style={styles.fieldGroup}>
    <Text style={[styles.inputLabel, { color: p.textSecondary }]}>{label}</Text>
    <View
      style={[
        styles.inputContainer,
        { backgroundColor: p.surface, borderColor: p.border },
      ]}
    >
      <Ionicons name={icon} size={18} color={p.textMuted} style={styles.fieldIcon} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={p.textMuted}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? 'none'}
        autoCorrect={false}
        secureTextEntry={secure && !secureVisible}
        maxLength={maxLength}
        selectionColor={p.signal}
        style={[styles.input, { color: p.textMain }]}
      />
      {secure && onToggleSecure ? (
        <TouchableOpacity
          onPress={onToggleSecure}
          style={styles.eyeBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole={'button'}
          accessibilityLabel={secureVisible ? 'Hide password' : 'Show password'}
        >
          <Ionicons
            name={secureVisible ? 'eye-off-outline' : 'eye-outline'}
            size={18}
            color={p.textMuted}
          />
        </TouchableOpacity>
      ) : null}
    </View>
  </View>
);

interface LedgerButtonProps {
  label: string;
  onPress: () => void;
  p: LedgerPalette;
  loading?: boolean;
  disabled?: boolean;
  tone?: 'primary' | 'danger' | 'ghost';
  icon?: IoniconName;
}

const LedgerButton: React.FC<LedgerButtonProps> = ({
  label,
  onPress,
  p,
  loading = false,
  disabled = false,
  tone = 'primary',
  icon,
}) => {
  const inactive = disabled || loading;
  const background =
    tone === 'ghost' ? 'transparent' : tone === 'danger' ? p.dangerButton : p.signal;
  const border = tone === 'ghost' ? p.border : background;
  const tint = tone === 'ghost' ? p.textSecondary : '#FFFFFF';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={inactive}
      activeOpacity={0.85}
      accessibilityRole={'button'}
      accessibilityLabel={label}
      style={[
        styles.ledgerButton,
        { backgroundColor: background, borderColor: border, opacity: inactive ? 0.55 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tint} />
      ) : (
        <>
          {icon ? (
            <Ionicons name={icon} size={17} color={tint} style={styles.buttonIcon} />
          ) : null}
          <Text style={[styles.ledgerButtonText, { color: tint }]}>{label}</Text>
        </>
      )}
    </TouchableOpacity>
  );
};

/* -------------------------------------------------------------------------- */
/* Screen                                                                     */
/* -------------------------------------------------------------------------- */

export const AccountSettingsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { isDark } = useTheme();
  const p = getLedgerPalette(isDark);
  const { user, applyAccountProfile, logout, resendVerification } = useAuth();
  const { showError, showInfo, showSuccess } = useToast();

  const { data: accountData, loading, error, refresh } = useApiResource<AccountProfile>(
    getAccountProfile,
    { refetchOnFocus: false },
  );

  /* ---- profile form ---- */
  const [firstName, setFirstName] = useState(user?.first_name ?? '');
  const [lastName, setLastName] = useState(user?.last_name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [marketingOptIn, setMarketingOptIn] = useState(Boolean(user?.marketing_opt_in));
  const [savingProfile, setSavingProfile] = useState(false);
  const [resending, setResending] = useState(false);
  const syncedKeyRef = useRef('');

  /* ---- avatar ---- */
  const [avatarSheetVisible, setAvatarSheetVisible] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarOverride, setAvatarOverride] = useState<string | null | undefined>(undefined);

  /* ---- password ---- */
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  /* ---- privacy & data ---- */
  const [exporting, setExporting] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);

  /* ---- two-factor ---- */
  const [twoFactorSetup, setTwoFactorSetup] = useState<TwoFactorSetup | null>(null);
  const [twoFactorLoading, setTwoFactorLoading] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [regeneratePassword, setRegeneratePassword] = useState('');
  const [showRegeneratePassword, setShowRegeneratePassword] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [showDisablePassword, setShowDisablePassword] = useState(false);

  const profile = accountData ?? user ?? null;
  // Session copy wins here so toggling 2FA updates the card immediately.
  const twoFactorEnabled = Boolean(user?.two_factor_enabled);
  const emailVerified = Boolean(user?.email_verified);
  const avatarUri = avatarFailed
    ? null
    : avatarOverride !== undefined
      ? avatarOverride
      : profile?.avatar_url ?? user?.avatar_url ?? null;
  const displayName =
    (firstName.trim() + ' ' + lastName.trim()).trim() || profile?.name || 'Your account';
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'U';

  const hasMinLength = newPassword.length >= 8;
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canChangePassword =
    currentPassword.length > 0 && hasMinLength && passwordsMatch && !savingPassword;

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile?.avatar_url]);

  // Keep the cached session aligned with the canonical account payload.
  useEffect(() => {
    if (!accountData) return;
    void applyAccountProfile(accountData);
  }, [accountData, applyAccountProfile]);

  // Hydrate the form whenever the server copy changes (never while typing).
  useEffect(() => {
    const source = accountData ?? user;
    if (!source) return;
    const key = [
      source.id,
      source.first_name,
      source.last_name,
      source.email,
      source.phone ?? '',
      String(source.marketing_opt_in),
    ].join('|');
    if (syncedKeyRef.current === key) return;
    syncedKeyRef.current = key;
    setFirstName(source.first_name ?? '');
    setLastName(source.last_name ?? '');
    setEmail(source.email ?? '');
    setPhone(source.phone ?? '');
    setMarketingOptIn(Boolean(source.marketing_opt_in));
  }, [accountData, user]);

  /* ---- profile actions ---- */
  const handleSaveProfile = useCallback(async () => {
    if (savingProfile) return;
    const first = firstName.trim();
    const last = lastName.trim();
    const mail = email.trim();

    if (!first || !last) {
      showError('First and last name are required.', 'Check your details');
      return;
    }
    if (!EMAIL_PATTERN.test(mail)) {
      showError('Enter a valid email address.', 'Check your details');
      return;
    }

    const emailChanged = mail.toLowerCase() !== (user?.email ?? '').toLowerCase();
    setSavingProfile(true);
    try {
      const updated = await updateAccountProfile({
        first_name: first,
        last_name: last,
        email: mail,
        phone: phone.trim() || null,
        marketing_opt_in: marketingOptIn,
      });
      await applyAccountProfile(updated);
      void refresh();
      if (emailChanged) {
        showInfo('We sent a verification link to the new address.', 'Email updated');
      } else {
        showSuccess('Your profile has been updated.', 'Profile saved');
      }
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not save your profile. Please try again.',
        'Save failed',
      );
    } finally {
      setSavingProfile(false);
    }
  }, [
    applyAccountProfile,
    email,
    firstName,
    lastName,
    marketingOptIn,
    phone,
    refresh,
    savingProfile,
    showError,
    showInfo,
    showSuccess,
    user?.email,
  ]);

  const handleResendEmail = useCallback(async () => {
    if (resending) return;
    setResending(true);
    try {
      const result = await resendVerification();
      if (result.ok) {
        showSuccess(
          result.message || 'Verification link sent to your inbox.',
          'Check your email',
        );
      } else {
        showError(result.error || 'Could not resend the verification email.', 'Resend failed');
      }
    } finally {
      setResending(false);
    }
  }, [resending, resendVerification, showError, showSuccess]);

  const uploadPickedAvatar = useCallback(
    async (uri: string) => {
      setAvatarBusy(true);
      try {
        const updated = await uploadAvatar(uri);
        await applyAccountProfile(updated);
        setAvatarOverride(updated.avatar_url ?? null);
        setAvatarFailed(false);
        void refresh();
        showSuccess('Your profile photo has been updated.', 'Photo saved');
      } catch (err) {
        showError(
          err instanceof ApiError ? err.message : 'Could not upload the photo. Please try again.',
          'Upload failed',
        );
      } finally {
        setAvatarBusy(false);
      }
    },
    [applyAccountProfile, refresh, showError, showSuccess],
  );

  const handlePickAvatar = useCallback(async () => {
    setAvatarSheetVisible(false);
    if (avatarBusy) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showInfo('Allow photo access to change your profile picture.', 'Permission needed');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.length) return;
      await uploadPickedAvatar(result.assets[0].uri);
    } catch {
      showError('Could not open the photo library. Please try again.', 'Gallery unavailable');
    }
  }, [avatarBusy, showError, showInfo, uploadPickedAvatar]);

  const handleTakeAvatar = useCallback(async () => {
    setAvatarSheetVisible(false);
    if (avatarBusy) return;
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        showInfo('Allow camera access to take your profile picture.', 'Permission needed');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.length) return;
      await uploadPickedAvatar(result.assets[0].uri);
    } catch {
      showError('Could not open the camera. Please try again.', 'Camera unavailable');
    }
  }, [avatarBusy, showError, showInfo, uploadPickedAvatar]);

  const handleRemoveAvatar = useCallback(async () => {
    setAvatarSheetVisible(false);
    if (avatarBusy || !avatarUri) return;
    setAvatarBusy(true);
    try {
      const updated = await removeAvatar();
      await applyAccountProfile(updated);
      setAvatarOverride(null);
      setAvatarFailed(false);
      void refresh();
      showSuccess('Your profile photo has been removed.', 'Photo removed');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not remove the photo. Please try again.',
        'Remove failed',
      );
    } finally {
      setAvatarBusy(false);
    }
  }, [applyAccountProfile, avatarBusy, avatarUri, refresh, showError, showSuccess]);

  /* ---- password ---- */
  const handleChangePassword = useCallback(async () => {
    if (savingPassword) return;
    if (!currentPassword) {
      showError('Enter your current password.', 'Check your password');
      return;
    }
    if (newPassword.length < 8) {
      showError('Use at least 8 characters for the new password.', 'Password too short');
      return;
    }
    if (newPassword !== confirmPassword) {
      showError('The new passwords do not match.', 'Check your password');
      return;
    }

    setSavingPassword(true);
    try {
      const message = await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showSuccess(message, 'Password updated');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not update your password. Please try again.',
        'Update failed',
      );
    } finally {
      setSavingPassword(false);
    }
  }, [confirmPassword, currentPassword, newPassword, savingPassword, showError, showSuccess]);

  /* ---- export & delete ---- */
  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const payload = await exportAccountData();
      const record = (payload ?? {}) as Record<string, unknown>;
      const directUrl =
        typeof record.download_url === 'string'
          ? record.download_url
          : typeof record.url === 'string'
            ? record.url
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

  const runDeleteAccount = useCallback(async () => {
    setDeleting(true);
    try {
      const message = await deleteAccount(deletePassword);
      setDeletePassword('');
      setDeleteModalVisible(false);
      showSuccess(message, 'Account deleted');
      await logout();
      navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not delete your account. Please try again.',
        'Delete failed',
      );
    } finally {
      setDeleting(false);
    }
  }, [deletePassword, logout, navigation, showError, showSuccess]);

  const openDeleteModal = useCallback(() => {
    setDeletePassword('');
    setDeleteModalVisible(true);
  }, []);

  const closeDeleteModal = useCallback(() => {
    if (deleting) return;
    setDeleteModalVisible(false);
    setDeletePassword('');
  }, [deleting]);

  const handleDeleteAccount = useCallback(() => {
    if (deleting) return;
    if (!deletePassword) {
      showError('Enter your password to confirm.', 'Password required');
      return;
    }
    void runDeleteAccount();
  }, [deletePassword, deleting, runDeleteAccount, showError]);

  /* ---- two-factor ---- */
  const loadTwoFactorSetup = useCallback(async () => {
    if (twoFactorLoading) return;
    setTwoFactorLoading(true);
    try {
      const setup = await setupTwoFactor();
      setTwoFactorSetup(setup);
      setCopiedSecret(false);
      setTwoFactorCode('');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not start the two-factor setup.',
        '2FA setup failed',
      );
    } finally {
      setTwoFactorLoading(false);
    }
  }, [showError, twoFactorLoading]);

  // The reference flow opens straight into the QR step when 2FA is off.
  const autoSetupRef = useRef(false);
  useEffect(() => {
    if (autoSetupRef.current || !user || twoFactorEnabled) return;
    autoSetupRef.current = true;
    void loadTwoFactorSetup();
  }, [loadTwoFactorSetup, twoFactorEnabled, user]);

  const handleCopySecret = useCallback(async () => {
    if (!twoFactorSetup?.secret) return;
    await Clipboard.setStringAsync(twoFactorSetup.secret);
    setCopiedSecret(true);
  }, [twoFactorSetup?.secret]);

  const handleCopyCodes = useCallback(async () => {
    if (!recoveryCodes.length) return;
    await Clipboard.setStringAsync(recoveryCodes.join('\n'));
    setCodesCopied(true);
    showInfo('Backup codes copied to the clipboard.', 'Codes copied');
  }, [recoveryCodes, showInfo]);

  const handleConfirmTwoFactor = useCallback(async () => {
    if (!twoFactorSetup || twoFactorBusy) return;
    const code = twoFactorCode.replace(/[^0-9]/g, '');
    if (code.length < 6) {
      showError('Enter the 6-digit code from your authenticator app.', 'Invalid code');
      return;
    }
    setTwoFactorBusy(true);
    try {
      const result = await confirmTwoFactor(twoFactorSetup.secret, code);
      setRecoveryCodes(result.recoveryCodes);
      setTwoFactorCode('');
      setTwoFactorSetup(null);
      setCodesCopied(false);
      await applyAccountProfile({ two_factor_enabled: true });
      void refresh();
      showSuccess(result.message || 'Two-factor authentication is now enabled.', '2FA enabled');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not verify the code. Please try again.',
        'Verification failed',
      );
    } finally {
      setTwoFactorBusy(false);
    }
  }, [
    applyAccountProfile,
    refresh,
    showError,
    showSuccess,
    twoFactorBusy,
    twoFactorCode,
    twoFactorSetup,
  ]);

  const handleRegenerateCodes = useCallback(async () => {
    if (twoFactorBusy) return;
    if (!regeneratePassword) {
      showError('Enter your account password to continue.', 'Password required');
      return;
    }
    setTwoFactorBusy(true);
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
      setTwoFactorBusy(false);
    }
  }, [regeneratePassword, showError, showSuccess, twoFactorBusy]);

  const handleDisableTwoFactor = useCallback(async () => {
    if (twoFactorBusy) return;
    if (!disablePassword) {
      showError('Enter your account password to continue.', 'Password required');
      return;
    }
    setTwoFactorBusy(true);
    try {
      const message = await disableTwoFactor(disablePassword);
      setDisableOpen(false);
      setDisablePassword('');
      setRecoveryCodes([]);
      setTwoFactorSetup(null);
      await applyAccountProfile({ two_factor_enabled: false });
      void refresh();
      showSuccess(message, '2FA disabled');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not disable two-factor authentication.',
        'Disable failed',
      );
    } finally {
      setTwoFactorBusy(false);
    }
  }, [
    applyAccountProfile,
    disablePassword,
    refresh,
    showError,
    showSuccess,
    twoFactorBusy,
  ]);

  const qrSvg = twoFactorSetup?.qrCodeSvg?.trim() ?? '';
  const otpauthUri = twoFactorSetup
    ? 'otpauth://totp/TMM%20Patente:' +
      encodeURIComponent(user?.email ?? 'learner') +
      '?secret=' +
      encodeURIComponent(twoFactorSetup.secret) +
      '&issuer=TMM%20Patente'
    : '';

  /* ------------------------------------------------------------------------ */
  /* Render                                                                   */
  /* ------------------------------------------------------------------------ */

  const headerNode = (
    <View style={[styles.headerBar, { backgroundColor: p.surface, borderBottomColor: p.border }]}>
      <TouchableOpacity
        style={[styles.backButton, { backgroundColor: p.surfaceElevated }]}
        onPress={() => navigation.goBack()}
        activeOpacity={0.8}
        accessibilityRole={'button'}
        accessibilityLabel={'Go back'}
      >
        <Ionicons name={'arrow-back'} size={20} color={p.textMain} />
      </TouchableOpacity>
      <View style={styles.headerTitleGroup}>
        <Text style={[styles.headerTitle, { color: p.textMain }]}>Account & Security</Text>
        <Text style={[styles.headerSubtitle, { color: p.textSecondary }]}>Profile, password and 2FA</Text>
      </View>
      <View
        style={[
          styles.statusPill,
          { backgroundColor: emailVerified ? p.emeraldTint : p.amberTint },
        ]}
      >
        <View
          style={[styles.statusDot, { backgroundColor: emailVerified ? p.emerald : p.amber }]}
        />
        <Text
          style={[styles.statusPillText, { color: emailVerified ? p.emerald : p.amber }]}
        >
          {emailVerified ? 'VERIFIED' : 'PENDING'}
        </Text>
      </View>
    </View>
  );

  if (!user) {
    return (
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: p.canvas }]}
        edges={['top', 'left', 'right']}
      >
        {headerNode}
        <View style={styles.stateWrap}>
          <View
            style={[styles.stateCard, { backgroundColor: p.surface, borderColor: p.border }]}
          >
            <View style={[styles.stateIcon, { backgroundColor: p.signalTint }]}>
              <Ionicons name={'person-circle-outline'} size={34} color={p.signal} />
            </View>
            <Text style={[styles.stateTitle, { color: p.textMain }]}>
              Sign in to manage your account
            </Text>
            <Text style={[styles.stateBody, { color: p.textSecondary }]}>
              Profile details, password and two-factor settings live here.
            </Text>
            <LedgerButton
              label={'Go back'}
              icon={'arrow-back'}
              onPress={() => navigation.goBack()}
              p={p}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: p.canvas }]}
      edges={['top', 'left', 'right']}
    >
      {headerNode}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps={'handled'}
          showsVerticalScrollIndicator={false}
        >
          {error ? (
            <View
              style={[
                styles.errorBanner,
                { backgroundColor: p.dangerSurface, borderColor: p.dangerBorder },
              ]}
            >
              <Ionicons name={'alert-circle-outline'} size={16} color={p.dangerText} />
              <Text style={[styles.errorBannerText, { color: p.dangerText }]}>{error}</Text>
              <TouchableOpacity
                onPress={() => void refresh()}
                accessibilityRole={'button'}
                accessibilityLabel={'Retry loading your account'}
              >
                <Text style={[styles.errorRetry, { color: p.dangerText }]}>RETRY</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {loading && !accountData ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size={'small'} color={p.signal} />
              <Text style={[styles.loadingText, { color: p.textMuted }]}>
                Loading your account...
              </Text>
            </View>
          ) : null}

          {/* 1 - Profile picture & basic details ----------------------------- */}
          <View
            style={[
              styles.card,
              { backgroundColor: p.surface, borderColor: p.border },
              cardShadow(2, isDark),
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={[styles.iconCircle, { backgroundColor: p.signalTint }]}>
                <Ionicons name={'person-outline'} size={18} color={p.signal} />
              </View>
              <View style={styles.cardHeaderText}>
                <Text style={[styles.cardTitle, { color: p.textMain }]}>
                  Profile picture & basic details
                </Text>
                <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                  Photo, contact details and preferences
                </Text>
              </View>
              <Text style={[styles.sectionNumber, { color: p.textMuted }]}>01</Text>
            </View>

            <View style={styles.identityRow}>
              <TouchableOpacity
                style={styles.avatarWrap}
                onPress={() => setAvatarSheetVisible(true)}
                activeOpacity={0.85}
                accessibilityRole={'button'}
                accessibilityLabel={'Change profile photo'}
              >
                {avatarUri && !avatarFailed ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={styles.avatarImage}
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  <View style={[styles.avatarFallback, { backgroundColor: p.signalTint }]}>
                    <Text style={[styles.avatarInitials, { color: p.signal }]}>{initials}</Text>
                  </View>
                )}
                {avatarBusy ? (
                  <View style={styles.avatarBusyOverlay}>
                    <ActivityIndicator size={'small'} color={'#FFFFFF'} />
                  </View>
                ) : null}
                <View
                  style={[
                    styles.cameraBadge,
                    { backgroundColor: p.signal, borderColor: p.surface },
                  ]}
                >
                  <Ionicons name={'camera'} size={11} color={'#FFFFFF'} />
                </View>
              </TouchableOpacity>
              <View style={styles.identityInfo}>
                <Text
                  style={[styles.identityName, { color: p.textMain }]}
                  numberOfLines={1}
                >
                  {displayName}
                </Text>
                <View style={styles.identityMetaRow}>
                  <View
                    style={[
                      styles.tierPill,
                      { backgroundColor: p.signalTint, borderColor: p.signalTintBorder },
                    ]}
                  >
                    <Text style={[styles.tierPillText, { color: p.signal }]}>STUDENT</Text>
                  </View>
                  <Text
                    style={[styles.identityId, { color: p.textMuted }]}
                    numberOfLines={1}
                  >
                    {'ID ' + (profile?.id ?? '-')}
                  </Text>
                </View>
                <Text
                  style={[styles.identityEmail, { color: p.textSecondary }]}
                  numberOfLines={1}
                >
                  {email || 'No email yet'}
                </Text>
              </View>
            </View>
            <View style={styles.avatarActionsRow}>
              <TouchableOpacity
                style={[
                  styles.avatarActionBtn,
                  { borderColor: p.border, backgroundColor: p.surfaceElevated },
                ]}
                onPress={() => setAvatarSheetVisible(true)}
                disabled={avatarBusy}
                activeOpacity={0.8}
                accessibilityRole={'button'}
                accessibilityLabel={avatarUri ? 'Change profile photo' : 'Upload a profile photo'}
              >
                <Ionicons name={'camera-outline'} size={15} color={p.signal} />
                <Text style={[styles.avatarActionText, { color: p.signal }]}>
                  {avatarBusy ? 'Uploading...' : avatarUri ? 'Change photo' : 'Upload photo'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.avatarActionBtn,
                  {
                    borderColor: p.dangerBorder,
                    backgroundColor: p.dangerSurface,
                    opacity: avatarUri && !avatarBusy ? 1 : 0.45,
                  },
                ]}
                onPress={() => void handleRemoveAvatar()}
                disabled={!avatarUri || avatarBusy}
                activeOpacity={0.8}
                accessibilityRole={'button'}
                accessibilityLabel={'Remove the profile photo'}
              >
                <Ionicons name={'trash-outline'} size={15} color={p.rose} />
                <Text style={[styles.avatarActionText, { color: p.rose }]}>Remove photo</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.divider, { backgroundColor: p.borderSoft }]} />

            <View style={styles.nameRow}>
              <View style={styles.nameField}>
                <Field
                  label={'FIRST NAME'}
                  icon={'person-outline'}
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder={'Marco'}
                  autoCapitalize={'words'}
                  p={p}
                />
              </View>
              <View style={styles.nameField}>
                <Field
                  label={'LAST NAME'}
                  icon={'person-outline'}
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder={'Rossi'}
                  autoCapitalize={'words'}
                  p={p}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={[styles.inputLabel, { color: p.textSecondary }]}>EMAIL ADDRESS</Text>
                {emailVerified ? (
                  <View
                    style={[
                      styles.verifiedTag,
                      { backgroundColor: p.emeraldTint, borderColor: p.emerald },
                    ]}
                  >
                    <Ionicons name={'checkmark-circle'} size={12} color={p.emerald} />
                    <Text style={[styles.verifiedTagText, { color: p.emerald }]}>VERIFIED</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => void handleResendEmail()}
                    disabled={resending}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole={'button'}
                    accessibilityLabel={'Resend verification email'}
                  >
                    <Text style={[styles.resendLink, { color: p.signal }]}>
                      {resending ? 'SENDING...' : 'RESEND LINK'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              <View
                style={[
                  styles.inputContainer,
                  { backgroundColor: p.surface, borderColor: p.border },
                ]}
              >
                <Ionicons
                  name={'mail-outline'}
                  size={18}
                  color={p.textMuted}
                  style={styles.fieldIcon}
                />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder={'you@example.com'}
                  placeholderTextColor={p.textMuted}
                  keyboardType={'email-address'}
                  autoCapitalize={'none'}
                  autoCorrect={false}
                  selectionColor={p.signal}
                  style={[styles.input, { color: p.textMain }]}
                />
              </View>
            </View>

            <PhoneInputField
              value={phone}
              onChangePhone={(value) => setPhone(value.fullNumber)}
              label={'PHONE NUMBER'}
              placeholder={'345 678 9012'}
              defaultCountry={'IT'}
            />
            <Text style={[styles.hintText, { color: p.textMuted }]}>
              Used for TMM support calls only. Never shown publicly.
            </Text>

            <View style={styles.marketingRow}>
              <View style={styles.marketingTextGroup}>
                <Text style={[styles.marketingTitle, { color: p.textMain }]}>Marketing emails</Text>
                <Text style={[styles.marketingSub, { color: p.textSecondary }]}>
                  Offers, exam tips and product news
                </Text>
              </View>
              <Switch
                value={marketingOptIn}
                onValueChange={setMarketingOptIn}
                trackColor={{ false: p.border, true: p.signalTintBorder }}
                thumbColor={marketingOptIn ? p.signal : p.surface}
                ios_backgroundColor={p.border}
              />
            </View>

            <LedgerButton
              label={'Save changes'}
              icon={'checkmark'}
              loading={savingProfile}
              disabled={savingProfile}
              onPress={() => void handleSaveProfile()}
              p={p}
            />
          </View>

          {/* 2 - Update password --------------------------------------------- */}
          <View
            style={[
              styles.card,
              { backgroundColor: p.surface, borderColor: p.border },
              cardShadow(1, isDark),
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={[styles.iconCircle, { backgroundColor: p.signalTint }]}>
                <Ionicons name={'lock-closed-outline'} size={18} color={p.signal} />
              </View>
              <View style={styles.cardHeaderText}>
                <Text style={[styles.cardTitle, { color: p.textMain }]}>Update password</Text>
                <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                  Current, new and confirmation
                </Text>
              </View>
              <Text style={[styles.sectionNumber, { color: p.textMuted }]}>02</Text>
            </View>

            <Field
              label={'CURRENT PASSWORD'}
              icon={'lock-closed-outline'}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder={'Your current password'}
              secure
              secureVisible={showCurrentPassword}
              onToggleSecure={() => setShowCurrentPassword((value) => !value)}
              p={p}
            />
            <Field
              label={'NEW PASSWORD'}
              icon={'lock-open-outline'}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder={'At least 8 characters'}
              secure
              secureVisible={showNewPassword}
              onToggleSecure={() => setShowNewPassword((value) => !value)}
              p={p}
            />
            <Field
              label={'CONFIRM NEW PASSWORD'}
              icon={'lock-open-outline'}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder={'Repeat the new password'}
              secure
              secureVisible={showConfirmPassword}
              onToggleSecure={() => setShowConfirmPassword((value) => !value)}
              p={p}
            />

            <View
              style={[
                styles.hintBox,
                { backgroundColor: p.surfaceElevated, borderColor: p.border },
              ]}
            >
              <View style={styles.hintRow}>
                <Ionicons
                  name={hasMinLength ? 'checkmark-circle' : 'ellipse-outline'}
                  size={14}
                  color={hasMinLength ? p.emerald : p.textMuted}
                />
                <Text
                  style={[
                    styles.hintRowText,
                    { color: hasMinLength ? p.emerald : p.textMuted },
                  ]}
                >
                  {'At least 8 characters'}
                </Text>
              </View>
              <View style={styles.hintRow}>
                <Ionicons
                  name={passwordsMatch ? 'checkmark-circle' : 'ellipse-outline'}
                  size={14}
                  color={passwordsMatch ? p.emerald : p.textMuted}
                />
                <Text
                  style={[
                    styles.hintRowText,
                    { color: passwordsMatch ? p.emerald : p.textMuted },
                  ]}
                >
                  {'Both new passwords match'}
                </Text>
              </View>
            </View>

            <LedgerButton
              label={'Update password'}
              icon={'key-outline'}
              loading={savingPassword}
              disabled={!canChangePassword}
              onPress={() => void handleChangePassword()}
              p={p}
            />
          </View>

          {/* 3 - Two-factor authentication ----------------------------------- */}
          <View
            style={[
              styles.card,
              { backgroundColor: p.surface, borderColor: p.border },
              cardShadow(1, isDark),
            ]}
          >
            <View style={styles.stateRow}>
              <View style={[styles.cardHeader, styles.flex]}>
                <View style={[styles.iconCircle, { backgroundColor: p.signalTint }]}>
                  <Ionicons name={'shield-checkmark-outline'} size={18} color={p.signal} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={[styles.cardTitle, { color: p.textMain }]}>Two-factor authentication</Text>
                  <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                    Authenticator app code at sign-in
                  </Text>
                </View>
                <Text style={[styles.sectionNumber, { color: p.textMuted }]}>03</Text>
              </View>
              <View
                style={[
                  styles.stateBadge,
                  {
                    backgroundColor: twoFactorEnabled ? p.emeraldTint : p.surfaceElevated,
                    borderColor: twoFactorEnabled ? p.emerald : p.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.stateBadgeText,
                    { color: twoFactorEnabled ? p.emerald : p.textMuted },
                  ]}
                >
                  {twoFactorEnabled ? 'ENABLED' : 'DISABLED'}
                </Text>
              </View>
            </View>

            {!twoFactorEnabled ? (
              <>{!twoFactorSetup ? (
                <>
                  <Text style={[styles.bodyText, { color: p.textSecondary }]}>
                    Add a second step with Google Authenticator, Authy or 1Password.
                  </Text>
                  <LedgerButton
                    label={'Generate QR code'}
                    icon={'qr-code-outline'}
                    loading={twoFactorLoading}
                    disabled={twoFactorLoading}
                    onPress={() => void loadTwoFactorSetup()}
                    p={p}
                  />
                </>
              ) : (
                <>
                  <View style={styles.stepHeader}>
                    <View style={[styles.stepBadge, { backgroundColor: p.signalTint }]}>
                      <Text style={[styles.stepBadgeText, { color: p.signal }]}>STEP 1</Text>
                    </View>
                    <Text style={[styles.stepTitle, { color: p.textMain }]}>Scan the QR code</Text>
                  </View>
                  <Text style={[styles.bodyText, { color: p.textSecondary }]}>
                    Open your authenticator app and scan the code below.
                  </Text>
                  <View
                    style={[styles.qrBox, { backgroundColor: '#FFFFFF', borderColor: p.border }]}
                  >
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
                    onPress={() => void loadTwoFactorSetup()}
                    disabled={twoFactorLoading}
                    activeOpacity={0.7}
                    accessibilityRole={'button'}
                    accessibilityLabel={'Refresh the QR code'}
                  >
                    <Ionicons name={'refresh-outline'} size={14} color={p.signal} />
                    <Text style={[styles.inlineLinkText, { color: p.signal }]}>
                      {twoFactorLoading ? 'Refreshing...' : 'Refresh code'}
                    </Text>
                  </TouchableOpacity>

                  <View
                    style={[
                      styles.secretBox,
                      { backgroundColor: p.surfaceElevated, borderColor: p.border },
                    ]}
                  >
                    <View style={styles.secretTextGroup}>
                      <Text style={[styles.secretLabel, { color: p.textMuted }]}>
                        MANUAL SETUP KEY
                      </Text>
                      <Text
                        style={[
                          styles.secretValue,
                          { color: p.textMain, fontFamily: MONO },
                        ]}
                        numberOfLines={1}
                        selectable
                      >
                        {twoFactorSetup.secret}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.copyBtn,
                        { borderColor: p.border, backgroundColor: p.surface },
                      ]}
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

                  <View style={[styles.divider, { backgroundColor: p.borderSoft }]} />

                  <View style={styles.stepHeader}>
                    <View style={[styles.stepBadge, { backgroundColor: p.signalTint }]}>
                      <Text style={[styles.stepBadgeText, { color: p.signal }]}>STEP 2</Text>
                    </View>
                    <Text style={[styles.stepTitle, { color: p.textMain }]}>
                      Enter the 6-digit code
                    </Text>
                  </View>
                  <Text style={[styles.totpLabel, { color: p.textSecondary }]}>
                    VERIFICATION CODE
                  </Text>
                  <TextInput
                    value={twoFactorCode}
                    onChangeText={(value) =>
                      setTwoFactorCode(value.replace(/[^0-9]/g, '').slice(0, 6))
                    }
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
                    loading={twoFactorBusy}
                    disabled={twoFactorBusy}
                    onPress={() => void handleConfirmTwoFactor()}
                    p={p}
                  />
                </>
              )}</>
            ) : (
              <>
                <View
                  style={[
                    styles.activeBox,
                    { backgroundColor: p.emeraldTint, borderColor: p.emerald },
                  ]}
                >
                  <Ionicons name={'shield-checkmark'} size={20} color={p.emerald} />
                  <View style={styles.activeBoxText}>
                    <Text style={[styles.activeTitle, { color: p.emerald }]}>
                      Two-factor authentication is on
                    </Text>
                    <Text style={[styles.activeBody, { color: p.emerald }]}>
                      Backup codes are required if you lose your device.
                    </Text>
                  </View>
                </View>

                {recoveryCodes.length ? (
                  <View style={styles.recoveryBlock}>
                    <View style={styles.recoveryHeader}>
                      <Text style={[styles.inputLabel, { color: p.textSecondary }]}>
                        BACKUP CODES
                      </Text>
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
                      {recoveryCodes.map((code, index) => (
                        <View
                          key={code + '-' + index}
                          style={[
                            styles.recoveryItem,
                            { backgroundColor: p.surfaceElevated, borderColor: p.border },
                          ]}
                        >
                          <Text
                            style={[
                              styles.recoveryCode,
                              { color: p.textMain, fontFamily: MONO },
                            ]}
                          >
                            {code}
                          </Text>
                        </View>
                      ))}
                    </View>
                    <Text style={[styles.hintText, { color: p.textMuted }]}>
                      Each code works once. Store them away from this device.
                    </Text>
                  </View>
                ) : null}

                <View style={[styles.divider, { backgroundColor: p.borderSoft }]} />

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
                        <Text style={[styles.inlineCancelText, { color: p.textMuted }]}>
                          Cancel
                        </Text>
                      </TouchableOpacity>
                      <View style={styles.inlinePrimary}>
                        <LedgerButton
                          label={'Generate'}
                          loading={twoFactorBusy}
                          disabled={twoFactorBusy}
                          onPress={() => void handleRegenerateCodes()}
                          p={p}
                        />
                      </View>
                    </View>
                  </View>
                )}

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
                      Turn off two-factor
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
                        <Text style={[styles.inlineCancelText, { color: p.textMuted }]}>
                          Cancel
                        </Text>
                      </TouchableOpacity>
                      <View style={styles.inlinePrimary}>
                        <LedgerButton
                          label={'Disable'}
                          tone={'danger'}
                          loading={twoFactorBusy}
                          disabled={twoFactorBusy}
                          onPress={() => void handleDisableTwoFactor()}
                          p={p}
                        />
                      </View>
                    </View>
                  </View>
                )}
              </>
            )}
          </View>

          {/* 4 - Privacy & account deletion ---------------------------------- */}
          <View
            style={[
              styles.card,
              { backgroundColor: p.surface, borderColor: p.border },
              cardShadow(1, isDark),
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={[styles.iconCircle, { backgroundColor: p.signalTint }]}>
                <Ionicons name={'shield-half-outline'} size={18} color={p.signal} />
              </View>
              <View style={styles.cardHeaderText}>
                <Text style={[styles.cardTitle, { color: p.textMain }]}>
                  Privacy & account deletion
                </Text>
                <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                  Export your data or erase the account
                </Text>
              </View>
              <Text style={[styles.sectionNumber, { color: p.textMuted }]}>04</Text>
            </View>

            <TouchableOpacity
              style={[styles.actionRow, { borderColor: p.border }]}
              onPress={() => void handleExport()}
              disabled={exporting}
              activeOpacity={0.8}
              accessibilityRole={'button'}
              accessibilityLabel={'Export account data'}
            >
              <View style={[styles.actionIcon, { backgroundColor: p.signalTint }]}>
                {exporting ? (
                  <ActivityIndicator size={'small'} color={p.signal} />
                ) : (
                  <Ionicons name={'download-outline'} size={18} color={p.signal} />
                )}
              </View>
              <View style={styles.actionTextGroup}>
                <Text style={[styles.actionTitle, { color: p.textMain }]}>Export account data</Text>
                <Text style={[styles.actionSubtitle, { color: p.textSecondary }]}>
                  GDPR archive of your profile and progress
                </Text>
              </View>
              <Ionicons name={'chevron-forward'} size={16} color={p.textMuted} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: p.borderSoft }]} />

            <View
              style={[styles.warningBox, { backgroundColor: p.dangerSurface, borderColor: p.dangerBorder }]}
            >
              <Ionicons name={'warning-outline'} size={16} color={p.dangerText} />
              <Text style={[styles.warningBoxText, { color: p.dangerText }]}>
                Deleting anonymises your profile and unlinks every certificate. It cannot be undone.
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.deleteRow,
                { borderColor: p.dangerBorder, backgroundColor: p.dangerSurface },
              ]}
              onPress={openDeleteModal}
              activeOpacity={0.85}
              accessibilityRole={'button'}
              accessibilityLabel={'Delete account'}
            >
              <Ionicons name={'trash-outline'} size={18} color={p.dangerText} />
              <View style={styles.actionTextGroup}>
                <Text style={[styles.deleteRowTitle, { color: p.dangerText }]}>Delete account</Text>
                <Text style={[styles.deleteRowSub, { color: p.dangerText }]}>
                  Password confirmation required
                </Text>
              </View>
              <Ionicons name={'chevron-forward'} size={16} color={p.dangerText} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.footer, { color: p.textMuted }]}>
            {'TMM Bangla Patente · Version 1.0.0'}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Avatar sheet ------------------------------------------------------ */}
      <Modal
        visible={avatarSheetVisible}
        transparent
        animationType={'slide'}
        onRequestClose={() => setAvatarSheetVisible(false)}
      >
        <View style={styles.modalRoot}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setAvatarSheetVisible(false)}
            accessibilityRole={'button'}
            accessibilityLabel={'Close the photo menu'}
          />
          <View style={[styles.avatarSheet, { backgroundColor: p.surface }]}>
            <View style={[styles.sheetHandle, { backgroundColor: p.border }]} />
            <Text style={[styles.sheetTitle, { color: p.textMain }]}>Profile photo</Text>
            <Text style={[styles.sheetSubtitle, { color: p.textSecondary }]}>
              Square images look best. Maximum 5 MB.
            </Text>

            <TouchableOpacity
              style={[styles.sheetOption, { borderColor: p.border }]}
              onPress={() => void handlePickAvatar()}
              activeOpacity={0.8}
              accessibilityRole={'button'}
              accessibilityLabel={'Choose a photo from the gallery'}
            >
              <Ionicons name={'images-outline'} size={19} color={p.textMain} />
              <Text style={[styles.sheetOptionText, { color: p.textMain }]}>Choose from gallery</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sheetOption, { borderColor: p.border }]}
              onPress={() => void handleTakeAvatar()}
              activeOpacity={0.8}
              accessibilityRole={'button'}
              accessibilityLabel={'Take a photo with the camera'}
            >
              <Ionicons name={'camera-outline'} size={19} color={p.textMain} />
              <Text style={[styles.sheetOptionText, { color: p.textMain }]}>Take a photo</Text>
            </TouchableOpacity>

            {avatarUri ? (
              <TouchableOpacity
                style={[styles.sheetOption, { borderColor: p.dangerBorder }]}
                onPress={() => void handleRemoveAvatar()}
                activeOpacity={0.8}
                accessibilityRole={'button'}
                accessibilityLabel={'Remove the profile photo'}
              >
                <Ionicons name={'trash-outline'} size={19} color={p.rose} />
                <Text style={[styles.sheetOptionText, { color: p.rose }]}>Remove photo</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[styles.sheetOption, styles.sheetOptionLast, { borderColor: p.border }]}
              onPress={() => setAvatarSheetVisible(false)}
              activeOpacity={0.8}
              accessibilityRole={'button'}
              accessibilityLabel={'Cancel the photo menu'}
            >
              <Text style={[styles.sheetOptionText, { color: p.textMuted }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Delete account modal ---------------------------------------------- */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType={'fade'}
        onRequestClose={closeDeleteModal}
      >
        <View style={styles.modalRoot}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={closeDeleteModal}
            accessibilityRole={'button'}
            accessibilityLabel={'Close the delete account dialog'}
          />
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.deleteModalWrap} pointerEvents={'box-none'}>
              <View
                style={[
                  styles.deleteModalCard,
                  { backgroundColor: p.surface, borderColor: p.border },
                  cardShadow(3, isDark),
                ]}
              >
                <View style={styles.deleteModalHeader}>
                  <View style={[styles.deleteModalIcon, { backgroundColor: p.dangerSurface }]}>
                    <Ionicons name={'trash-outline'} size={20} color={p.dangerText} />
                  </View>
                  <View style={styles.cardHeaderText}>
                    <Text style={[styles.cardTitle, { color: p.textMain }]}>Delete account</Text>
                    <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
                      This cannot be undone
                    </Text>
                  </View>
                </View>
                <Text style={[styles.bodyText, { color: p.textSecondary }]}>
                  Enter your password to anonymise the profile and unlink your certificates.
                </Text>
                <Field
                  label={'PASSWORD'}
                  icon={'lock-closed-outline'}
                  value={deletePassword}
                  onChangeText={setDeletePassword}
                  placeholder={'Your current password'}
                  secure
                  secureVisible={showDeletePassword}
                  onToggleSecure={() => setShowDeletePassword((value) => !value)}
                  p={p}
                />
                <View style={styles.deleteModalActions}>
                  <TouchableOpacity
                    style={styles.inlineCancel}
                    onPress={closeDeleteModal}
                    accessibilityRole={'button'}
                    accessibilityLabel={'Cancel account deletion'}
                  >
                    <Text style={[styles.inlineCancelText, { color: p.textMuted }]}>Cancel</Text>
                  </TouchableOpacity>
                  <View style={styles.inlinePrimary}>
                    <LedgerButton
                      label={'Delete account'}
                      tone={'danger'}
                      loading={deleting}
                      disabled={deleting}
                      onPress={handleDeleteAccount}
                      p={p}
                    />
                  </View>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleGroup: { flex: 1 },
  headerTitle: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  headerSubtitle: { fontSize: 11, fontWeight: '500', marginTop: 1 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusPillText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  scrollContent: { padding: 16, gap: 14, paddingBottom: 40 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
  },
  errorBannerText: { flex: 1, fontSize: 12, fontWeight: '500', lineHeight: 17 },
  errorRetry: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  loadingText: { fontSize: 12, fontWeight: '500' },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 14 },
  identityRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  avatarWrap: { width: 54, height: 54 },
  avatarImage: { width: 54, height: 54, borderRadius: 27 },
  avatarFallback: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { fontSize: 18, fontWeight: '800', letterSpacing: 0.5 },
  avatarBusyOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 27,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityInfo: { flex: 1, gap: 4 },
  identityName: { fontSize: 15, fontWeight: '800' },
  identityMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tierPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  tierPillText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  identityId: { fontSize: 10, fontWeight: '600' },
  identityEmail: { fontSize: 12, fontWeight: '500' },
  avatarActionsRow: { flexDirection: 'row', gap: 8 },
  avatarActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderWidth: 1,
    borderRadius: 9,
  },
  avatarActionText: { fontSize: 12, fontWeight: '700' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardHeaderText: { flex: 1 },
  sectionNumber: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  cardSubtitle: { fontSize: 11, fontWeight: '500', marginTop: 2, lineHeight: 15 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: { flexDirection: 'row', gap: 10 },
  nameField: { flex: 1 },
  fieldGroup: { gap: 6 },
  inputLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    gap: 8,
  },
  fieldIcon: { marginTop: 1 },
  input: { flex: 1, height: '100%', fontSize: 14, fontWeight: '500', padding: 0 },
  eyeBtn: { padding: 4 },
  hintText: { fontSize: 11, fontWeight: '500', lineHeight: 16 },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  verifiedTagText: { fontSize: 8.5, fontWeight: '800', letterSpacing: 0.6 },
  resendLink: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  marketingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
  },
  marketingTextGroup: { flex: 1, gap: 2 },
  marketingTitle: { fontSize: 13, fontWeight: '700' },
  marketingSub: { fontSize: 11, fontWeight: '500', lineHeight: 15 },
  ledgerButton: {
    flexDirection: 'row',
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 18,
  },
  ledgerButtonText: { fontSize: 14, fontWeight: '800', letterSpacing: 0.1 },
  buttonIcon: {},
  bodyText: { fontSize: 12, fontWeight: '500', lineHeight: 18 },
  hintBox: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 6 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hintRowText: { fontSize: 11, fontWeight: '600' },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5 },
  stepBadgeText: { fontSize: 8.5, fontWeight: '800', letterSpacing: 0.8 },
  stepTitle: { fontSize: 13, fontWeight: '800' },
  qrBox: {
    alignSelf: 'center',
    width: 190,
    height: 190,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  inlineLinkText: { fontSize: 12, fontWeight: '700' },
  secretBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  secretTextGroup: { flex: 1, gap: 2 },
  secretLabel: { fontSize: 8.5, fontWeight: '800', letterSpacing: 0.7 },
  secretValue: { fontSize: 13, fontWeight: '600', letterSpacing: 1 },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 7,
    borderWidth: 1,
  },
  copyBtnText: { fontSize: 10, fontWeight: '700' },
  divider: { height: 1, width: '100%' },
  totpLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: -6 },
  totpInput: {
    height: 52,
    borderWidth: 1,
    borderRadius: 10,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 6,
    paddingHorizontal: 12,
  },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stateBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1 },
  stateBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  activeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  activeBoxText: { flex: 1, gap: 2 },
  activeTitle: { fontSize: 12.5, fontWeight: '800' },
  activeBody: { fontSize: 11, fontWeight: '500', lineHeight: 15 },
  recoveryBlock: { gap: 8 },
  recoveryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  copyInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  copyInlineText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  recoveryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  recoveryItem: {
    width: '48%',
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
  },
  recoveryCode: { fontSize: 12, fontWeight: '600', letterSpacing: 1 },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
  },
  secondaryActionText: { fontSize: 12.5, fontWeight: '700' },
  inlineForm: { gap: 12 },
  inlineActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inlinePrimary: { flex: 1 },
  inlineCancel: { height: 48, justifyContent: 'center', paddingHorizontal: 8 },
  inlineCancelText: { fontSize: 12, fontWeight: '700' },
  dangerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  dangerLinkText: { fontSize: 12, fontWeight: '700' },
  warningTextRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  warningText: { flex: 1, fontSize: 11, fontWeight: '600', lineHeight: 16 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderTopWidth: 1,
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTextGroup: { flex: 1, gap: 2 },
  actionTitle: { fontSize: 13, fontWeight: '700' },
  actionSubtitle: { fontSize: 11, fontWeight: '500' },
  deleteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 10,
  },
  deleteRowTitle: { fontSize: 13, fontWeight: '800' },
  deleteRowSub: { fontSize: 10.5, fontWeight: '500' },
  deleteModalWrap: { flex: 1, justifyContent: 'center', padding: 20 },
  deleteModalCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    gap: 14,
  },
  deleteModalHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteModalIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteModalActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  warningBox: { flexDirection: 'row', gap: 8, borderWidth: 1, borderRadius: 10, padding: 11 },
  warningBoxText: { flex: 1, fontSize: 11, fontWeight: '600', lineHeight: 16 },
  footer: { textAlign: 'center', fontSize: 10.5, fontWeight: '500', marginTop: 4 },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  stateCard: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    gap: 12,
    alignItems: 'center',
  },
  stateIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
  stateBody: { fontSize: 12, fontWeight: '500', lineHeight: 18, textAlign: 'center' },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
  },
  avatarSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 8,
  },
  sheetHandle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 10 },
  sheetTitle: { fontSize: 15, fontWeight: '800' },
  sheetSubtitle: { fontSize: 11.5, fontWeight: '500', marginBottom: 6 },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  sheetOptionText: { fontSize: 13.5, fontWeight: '600' },
  sheetOptionLast: { justifyContent: 'center' },
});
