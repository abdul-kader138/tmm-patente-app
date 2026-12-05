import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { ColorScheme } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeContext';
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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

/* -------------------------------------------------------------------------- */
/* Small building blocks                                                      */
/* -------------------------------------------------------------------------- */

interface FormFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  colors: ColorScheme;
  placeholder?: string;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  secureTextEntry?: boolean;
  maxLength?: number;
  editable?: boolean;
}

const FormField: React.FC<FormFieldProps> = ({
  label,
  value,
  onChangeText,
  colors,
  placeholder,
  keyboardType,
  autoCapitalize,
  secureTextEntry,
  maxLength,
  editable = true,
}) => (
  <View style={styles.field}>
    <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      keyboardType={keyboardType}
      autoCapitalize={autoCapitalize ?? 'none'}
      autoCorrect={false}
      secureTextEntry={secureTextEntry}
      maxLength={maxLength}
      editable={editable}
      selectionColor={colors.primary}
      style={[
        styles.input,
        {
          backgroundColor: colors.cardHighlight,
          borderColor: colors.border,
          color: colors.textPrimary,
          opacity: editable ? 1 : 0.6,
        },
      ]}
    />
  </View>
);

interface ActionButtonProps {
  label: string;
  onPress: () => void;
  colors: ColorScheme;
  loading?: boolean;
  disabled?: boolean;
  tone?: 'primary' | 'danger' | 'ghost';
}

const ActionButton: React.FC<ActionButtonProps> = ({
  label,
  onPress,
  colors,
  loading = false,
  disabled = false,
  tone = 'primary',
}) => {
  const isGhost = tone === 'ghost';
  const isDanger = tone === 'danger';
  const tint = isGhost ? colors.textPrimary : '#FFFFFF';

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.actionButton,
        {
          backgroundColor: isGhost ? 'transparent' : isDanger ? colors.error : colors.primary,
          borderColor: isGhost ? colors.border : isDanger ? colors.error : colors.primary,
          opacity: disabled ? 0.55 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tint} />
      ) : (
        <Text style={[styles.actionButtonText, { color: tint }]}>{label}</Text>
      )}
    </TouchableOpacity>
  );
};

interface SectionProps {
  title: string;
  children: React.ReactNode;
  colors: ColorScheme;
  style?: object;
}

const Section: React.FC<SectionProps> = ({ title, children, colors, style }) => (
  <View style={[styles.section, style]}>
    <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{title}</Text>
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {children}
    </View>
  </View>
);

/* -------------------------------------------------------------------------- */
/* Screen                                                                     */
/* -------------------------------------------------------------------------- */

type TwoFactorStep = 'idle' | 'setup' | 'codes' | 'regenerate' | 'disable';

export const AccountSettingsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { colors } = useTheme();
  const { user, applyAccountProfile, logout } = useAuth();
  const { showError, showInfo, showSuccess } = useToast();

  const { data: profile, loading, error, refresh } = useApiResource<AccountProfile>(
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
  const syncedKeyRef = useRef('');

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  /** Set right after an upload/remove so the new URL wins over the cached profile. */
  const [avatarOverride, setAvatarOverride] = useState<string | null | undefined>(undefined);

  /* ---- password form ---- */
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  /* ---- data & privacy ---- */
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  /* ---- two-factor modal ---- */
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [twoFactorStep, setTwoFactorStep] = useState<TwoFactorStep>('idle');
  const [twoFactorSetup, setTwoFactorSetup] = useState<TwoFactorSetup | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorPassword, setTwoFactorPassword] = useState('');
  const [twoFactorCodes, setTwoFactorCodes] = useState<string[]>([]);
  const [twoFactorMessage, setTwoFactorMessage] = useState('');
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);

  const twoFactorEnabled = Boolean(profile?.two_factor_enabled);
  const avatarUri =
    avatarFailed
      ? null
      : avatarOverride !== undefined
        ? avatarOverride
        : profile?.avatar_url ?? user?.avatar_url ?? null;
  const displayName =
    (firstName.trim() + ' ' + lastName.trim()).trim() ||
    profile?.name ||
    user?.name ||
    'Your account';

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile?.avatar_url]);

  useEffect(() => {
    if (!profile) return;
    const key = [
      profile.id,
      profile.first_name,
      profile.last_name,
      profile.email,
      profile.phone ?? '',
      profile.avatar_url ?? '',
      String(profile.two_factor_enabled),
    ].join('|');
    if (syncedKeyRef.current === key) return;
    syncedKeyRef.current = key;
    setFirstName(profile.first_name ?? '');
    setLastName(profile.last_name ?? '');
    setEmail(profile.email ?? '');
    setPhone(profile.phone ?? '');
    setMarketingOptIn(Boolean(profile.marketing_opt_in));
  }, [profile]);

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
      showSuccess('Your profile has been updated.', 'Profile saved');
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
    showSuccess,
  ]);

  const handlePickAvatar = useCallback(async () => {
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

      setAvatarBusy(true);
      const updated = await uploadAvatar(result.assets[0].uri);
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
  }, [applyAccountProfile, avatarBusy, refresh, showError, showInfo, showSuccess]);

  const handleRemoveAvatar = useCallback(async () => {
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

  const openDelete = useCallback(() => {
    setDeletePassword('');
    setDeleteOpen(true);
  }, []);

  const handleDeleteAccount = useCallback(async () => {
    if (deleting) return;
    if (!deletePassword) {
      showError('Enter your password to confirm.', 'Password required');
      return;
    }
    setDeleting(true);
    try {
      const message = await deleteAccount(deletePassword);
      setDeleteOpen(false);
      setDeletePassword('');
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
  }, [deletePassword, deleting, logout, navigation, showError, showSuccess]);

  /* ---- two-factor ---- */
  const resetTwoFactor = useCallback(() => {
    setTwoFactorStep('idle');
    setTwoFactorSetup(null);
    setTwoFactorCode('');
    setTwoFactorPassword('');
    setTwoFactorCodes([]);
    setTwoFactorMessage('');
  }, []);

  const openTwoFactor = useCallback(() => {
    resetTwoFactor();
    setTwoFactorOpen(true);
  }, [resetTwoFactor]);

  const closeTwoFactor = useCallback(() => {
    setTwoFactorOpen(false);
    resetTwoFactor();
  }, [resetTwoFactor]);

  const handleStartTwoFactor = useCallback(async () => {
    if (twoFactorBusy) return;
    setTwoFactorBusy(true);
    try {
      const setup = await setupTwoFactor();
      setTwoFactorSetup(setup);
      setTwoFactorStep('setup');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not start two-factor setup.',
        'Setup failed',
      );
    } finally {
      setTwoFactorBusy(false);
    }
  }, [showError, twoFactorBusy]);

  const handleConfirmTwoFactor = useCallback(async () => {
    if (twoFactorBusy || !twoFactorSetup) return;
    const code = twoFactorCode.replace(/\s+/g, '');
    if (code.length < 6) {
      showError('Enter the 6-digit code from your authenticator app.', 'Invalid code');
      return;
    }
    setTwoFactorBusy(true);
    try {
      const result = await confirmTwoFactor(twoFactorSetup.secret, code);
      setTwoFactorCodes(result.recoveryCodes);
      setTwoFactorMessage(result.message);
      setTwoFactorCode('');
      setTwoFactorStep('codes');
      await applyAccountProfile({ two_factor_enabled: true });
      void refresh();
      showSuccess('Two-factor authentication is now on.', '2FA enabled');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not verify the code. Please try again.',
        'Verification failed',
      );
    } finally {
      setTwoFactorBusy(false);
    }
  }, [applyAccountProfile, refresh, showError, showSuccess, twoFactorBusy, twoFactorCode, twoFactorSetup]);

  const handleRegenerateCodes = useCallback(async () => {
    if (twoFactorBusy) return;
    if (!twoFactorPassword) {
      showError('Enter your account password.', 'Password required');
      return;
    }
    setTwoFactorBusy(true);
    try {
      const result = await regenerateRecoveryCodes(twoFactorPassword);
      setTwoFactorCodes(result.recoveryCodes);
      setTwoFactorMessage(result.message);
      setTwoFactorPassword('');
      setTwoFactorStep('codes');
      showSuccess('New recovery codes generated.', 'Recovery codes');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not generate recovery codes.',
        'Request failed',
      );
    } finally {
      setTwoFactorBusy(false);
    }
  }, [showError, showSuccess, twoFactorBusy, twoFactorPassword]);

  const handleDisableTwoFactor = useCallback(async () => {
    if (twoFactorBusy) return;
    if (!twoFactorPassword) {
      showError('Enter your account password.', 'Password required');
      return;
    }
    setTwoFactorBusy(true);
    try {
      const message = await disableTwoFactor(twoFactorPassword);
      await applyAccountProfile({ two_factor_enabled: false });
      void refresh();
      closeTwoFactor();
      showSuccess(message, '2FA disabled');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not disable two-factor authentication.',
        'Request failed',
      );
    } finally {
      setTwoFactorBusy(false);
    }
  }, [applyAccountProfile, closeTwoFactor, refresh, showError, showSuccess, twoFactorBusy, twoFactorPassword]);

  const copyToClipboard = useCallback(
    async (value: string, label: string) => {
      if (!value) return;
      await Clipboard.setStringAsync(value);
      showInfo(label + ' copied to the clipboard.', 'Copied');
    },
    [showInfo],
  );

  const otpauthUri = useMemo(() => {
    if (!twoFactorSetup) return '';
    const label = encodeURIComponent('TMM Patente:' + (profile?.email ?? 'learner'));
    const issuer = encodeURIComponent('TMM Patente');
    return (
      'otpauth://totp/' +
      label +
      '?secret=' +
      encodeURIComponent(twoFactorSetup.secret) +
      '&issuer=' +
      issuer +
      '&algorithm=SHA1&digits=6&period=30'
    );
  }, [profile?.email, twoFactorSetup]);

  const recoveryCodesText = useMemo(() => twoFactorCodes.join('\n'), [twoFactorCodes]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.borderLight }]}>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Account & security</Text>
        <View style={styles.headerButton} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {loading && !profile ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={colors.primary} />
              <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading your profile...</Text>
            </View>
          ) : null}

          {error ? (
            <TouchableOpacity
              onPress={() => void refresh()}
              style={[styles.errorBar, { backgroundColor: colors.errorLight, borderColor: colors.error }]}
              accessibilityRole="button"
              accessibilityLabel="Retry loading the profile"
            >
              <Ionicons name="cloud-offline-outline" size={16} color={colors.error} />
              <Text style={[styles.errorText, { color: colors.error }]} numberOfLines={3}>
                {error}
              </Text>
              <Text style={[styles.errorRetry, { color: colors.error }]}>Retry</Text>
            </TouchableOpacity>
          ) : null}

          {/* Avatar */}
          <Section title="PROFILE PHOTO" colors={colors}>
            <View style={styles.avatarRow}>
              <View style={[styles.avatarWrap, { backgroundColor: colors.primaryLight }]}>
                {avatarUri ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={styles.avatarImage}
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  <Text style={[styles.avatarInitials, { color: colors.primary }]}>
                    {displayName
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part.charAt(0).toUpperCase())
                      .join('') || 'U'}
                  </Text>
                )}
                {avatarBusy ? (
                  <View style={styles.avatarOverlay}>
                    <ActivityIndicator color="#FFFFFF" />
                  </View>
                ) : null}
              </View>
              <View style={styles.avatarInfo}>
                <Text style={[styles.avatarName, { color: colors.textPrimary }]} numberOfLines={1}>
                  {displayName}
                </Text>
                <Text style={[styles.avatarSub, { color: colors.textMuted }]} numberOfLines={2}>
                  JPG, PNG or WEBP up to 5 MB. A square photo works best.
                </Text>
              </View>
            </View>

            <View style={styles.avatarActions}>
              <ActionButton
                label={avatarUri ? 'Change photo' : 'Upload photo'}
                onPress={() => void handlePickAvatar()}
                loading={avatarBusy}
                colors={colors}
                tone="primary"
              />
              {avatarUri ? (
                <ActionButton
                  label="Remove"
                  onPress={() => void handleRemoveAvatar()}
                  disabled={avatarBusy}
                  colors={colors}
                  tone="ghost"
                />
              ) : null}
            </View>
          </Section>

          {/* Profile details */}
          <Section title="PROFILE INFO" colors={colors}>
            <View style={styles.twoColumns}>
              <View style={styles.column}>
                <FormField label="First name" value={firstName} onChangeText={setFirstName} colors={colors} autoCapitalize="words" placeholder="Ada" />
              </View>
              <View style={styles.column}>
                <FormField label="Last name" value={lastName} onChangeText={setLastName} colors={colors} autoCapitalize="words" placeholder="Lovelace" />
              </View>
            </View>
            <FormField
              label="Email"
              value={email}
              onChangeText={setEmail}
              colors={colors}
              keyboardType="email-address"
              placeholder="you@example.com"
            />
            <FormField
              label="Phone"
              value={phone}
              onChangeText={setPhone}
              colors={colors}
              keyboardType="phone-pad"
              placeholder="+39 ..."
            />

            <View style={[styles.switchRow, { borderTopColor: colors.borderLight }]}>
              <View style={styles.switchTextWrap}>
                <Text style={[styles.switchTitle, { color: colors.textPrimary }]}>Product updates</Text>
                <Text style={[styles.switchSub, { color: colors.textMuted }]}>Occasional emails about new lessons and features.</Text>
              </View>
              <Switch
                value={marketingOptIn}
                onValueChange={setMarketingOptIn}
                trackColor={{ false: colors.indicatorInactive, true: colors.primary }}
                thumbColor="#FFFFFF"
                ios_backgroundColor={colors.indicatorInactive}
              />
            </View>

            <ActionButton
              label="Save profile"
              onPress={() => void handleSaveProfile()}
              loading={savingProfile}
              disabled={savingProfile}
              colors={colors}
            />
          </Section>

          {/* Password */}
          <Section title="CHANGE PASSWORD" colors={colors}>
            <FormField
              label="Current password"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              colors={colors}
              secureTextEntry
              placeholder="Your current password"
            />
            <FormField
              label="New password"
              value={newPassword}
              onChangeText={setNewPassword}
              colors={colors}
              secureTextEntry
              placeholder="At least 8 characters"
            />
            <FormField
              label="Confirm new password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              colors={colors}
              secureTextEntry
              placeholder="Repeat the new password"
            />
            <ActionButton
              label="Update password"
              onPress={() => void handleChangePassword()}
              loading={savingPassword}
              disabled={savingPassword}
              colors={colors}
            />
          </Section>

          {/* Two-factor */}
          <Section title="TWO-FACTOR AUTHENTICATION" colors={colors}>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: twoFactorEnabled ? colors.successLight : colors.chipBackground,
                    borderColor: twoFactorEnabled ? colors.success : colors.border,
                  },
                ]}
              >
                <Ionicons
                  name={twoFactorEnabled ? 'shield-checkmark-outline' : 'shield-outline'}
                  size={15}
                  color={twoFactorEnabled ? colors.success : colors.textMuted}
                />
                <Text
                  style={[
                    styles.statusPillText,
                    { color: twoFactorEnabled ? colors.success : colors.textMuted },
                  ]}
                >
                  {twoFactorEnabled ? 'Enabled' : 'Not enabled'}
                </Text>
              </View>
            </View>
            <Text style={[styles.helperText, { color: colors.textMuted }]}>
              {twoFactorEnabled
                ? 'A one-time code from your authenticator app is required at every sign-in.'
                : 'Add an authenticator app as a second step when you sign in.'}
            </Text>
            <ActionButton
              label={twoFactorEnabled ? 'Manage two-factor' : 'Set up two-factor'}
              onPress={openTwoFactor}
              colors={colors}
              tone={twoFactorEnabled ? 'ghost' : 'primary'}
            />
          </Section>

          {/* Privacy & data */}
          <Section title="PRIVACY & DATA" colors={colors}>
            <TouchableOpacity
              style={styles.linkRow}
              onPress={() => void handleExport()}
              disabled={exporting}
              accessibilityRole="button"
              accessibilityLabel="Export my data"
            >
              <View style={[styles.linkIcon, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="download-outline" size={18} color={colors.primary} />
              </View>
              <View style={styles.linkTextWrap}>
                <Text style={[styles.linkTitle, { color: colors.textPrimary }]}>Export my data</Text>
                <Text style={[styles.linkSub, { color: colors.textMuted }]}>
                  A copy of your profile, progress and settings.
                </Text>
              </View>
              {exporting ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              )}
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

            <TouchableOpacity
              style={styles.linkRow}
              onPress={openDelete}
              accessibilityRole="button"
              accessibilityLabel="Delete my account"
            >
              <View style={[styles.linkIcon, { backgroundColor: colors.errorLight }]}>
                <Ionicons name="trash-outline" size={18} color={colors.error} />
              </View>
              <View style={styles.linkTextWrap}>
                <Text style={[styles.linkTitle, { color: colors.error }]}>Delete my account</Text>
                <Text style={[styles.linkSub, { color: colors.textMuted }]}>
                  Permanently anonymises your account and progress.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </Section>

          <Text style={[styles.footerNote, { color: colors.textMuted }]}>
            Signed in as {profile?.email || user?.email || 'your account'}. Password changes sign out other sessions on the web.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Two-factor modal */}
      <Modal visible={twoFactorOpen} transparent animationType="slide" onRequestClose={closeTwoFactor}>
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>Two-factor authentication</Text>
              <TouchableOpacity onPress={closeTwoFactor} style={styles.sheetClose} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
              {twoFactorStep === 'idle' ? (
                <>
                  <Text style={[styles.sheetText, { color: colors.textMuted }]}>
                    {twoFactorEnabled
                      ? 'Two-factor authentication is enabled on this account.'
                      : 'Protect your account with a code from Google Authenticator, Authy or any TOTP app.'}
                  </Text>
                  {twoFactorEnabled ? (
                    <>
                      <ActionButton
                        label="Generate new recovery codes"
                        onPress={() => setTwoFactorStep('regenerate')}
                        colors={colors}
                      />
                      <ActionButton
                        label="Disable two-factor"
                        onPress={() => setTwoFactorStep('disable')}
                        colors={colors}
                        tone="danger"
                      />
                    </>
                  ) : (
                    <ActionButton
                      label="Start setup"
                      onPress={() => void handleStartTwoFactor()}
                      loading={twoFactorBusy}
                      colors={colors}
                    />
                  )}
                </>
              ) : null}

              {twoFactorStep === 'setup' && twoFactorSetup ? (
                <>
                  <Text style={[styles.sheetText, { color: colors.textMuted }]}>
                    Scan this code with your authenticator app, then enter the 6-digit code it shows.
                  </Text>
                  <View style={styles.qrBox}>
                    {twoFactorSetup.qrCodeSvg && twoFactorSetup.qrCodeSvg.trimStart().startsWith('<') ? (
                      <SvgXml xml={twoFactorSetup.qrCodeSvg} width={180} height={180} />
                    ) : (
                      <QRCode value={otpauthUri} size={180} color="#0F172A" backgroundColor="#FFFFFF" />
                    )}
                  </View>
                  <Text style={[styles.secretLabel, { color: colors.textMuted }]}>Or enter this key manually</Text>
                  <View style={[styles.secretBox, { backgroundColor: colors.cardHighlight, borderColor: colors.border }]}>
                    <Text selectable style={[styles.secretText, { color: colors.textPrimary }]}>
                      {twoFactorSetup.secret}
                    </Text>
                    <TouchableOpacity
                      onPress={() => void copyToClipboard(twoFactorSetup.secret, 'Setup key')}
                      accessibilityRole="button"
                      accessibilityLabel="Copy setup key"
                    >
                      <Ionicons name="copy-outline" size={18} color={colors.primary} />
                    </TouchableOpacity>
                  </View>
                  <FormField
                    label="6-digit code"
                    value={twoFactorCode}
                    onChangeText={setTwoFactorCode}
                    colors={colors}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder="123456"
                  />
                  <ActionButton
                    label="Verify & enable"
                    onPress={() => void handleConfirmTwoFactor()}
                    loading={twoFactorBusy}
                    disabled={twoFactorBusy}
                    colors={colors}
                  />
                  <ActionButton label="Cancel" onPress={resetTwoFactor} colors={colors} tone="ghost" />
                </>
              ) : null}

              {twoFactorStep === 'codes' ? (
                <>
                  <Text style={[styles.sheetText, { color: colors.textMuted }]}>
                    {twoFactorMessage || 'Keep these codes somewhere safe. Each one works once if you lose your phone.'}
                  </Text>
                  <View style={[styles.codesBox, { backgroundColor: colors.cardHighlight, borderColor: colors.border }]}>
                    {twoFactorCodes.length > 0 ? (
                      twoFactorCodes.map((code, index) => (
                        <Text key={index} selectable style={[styles.codeText, { color: colors.textPrimary }]}>
                          {code}
                        </Text>
                      ))
                    ) : (
                      <Text style={[styles.codeText, { color: colors.textMuted }]}>
                        No recovery codes were returned. Generate them again below.
                      </Text>
                    )}
                  </View>
                  {twoFactorCodes.length > 0 ? (
                    <ActionButton
                      label="Copy all codes"
                      onPress={() => void copyToClipboard(recoveryCodesText, 'Recovery codes')}
                      colors={colors}
                      tone="ghost"
                    />
                  ) : null}
                  <ActionButton label="Done" onPress={closeTwoFactor} colors={colors} />
                </>
              ) : null}

              {twoFactorStep === 'regenerate' ? (
                <>
                  <Text style={[styles.sheetText, { color: colors.textMuted }]}>
                    Confirm your password to replace the current recovery codes. Old codes stop working.
                  </Text>
                  <FormField
                    label="Account password"
                    value={twoFactorPassword}
                    onChangeText={setTwoFactorPassword}
                    colors={colors}
                    secureTextEntry
                    placeholder="Your password"
                  />
                  <ActionButton
                    label="Generate codes"
                    onPress={() => void handleRegenerateCodes()}
                    loading={twoFactorBusy}
                    disabled={twoFactorBusy}
                    colors={colors}
                  />
                  <ActionButton label="Back" onPress={resetTwoFactor} colors={colors} tone="ghost" />
                </>
              ) : null}

              {twoFactorStep === 'disable' ? (
                <>
                  <Text style={[styles.sheetText, { color: colors.textMuted }]}>
                    Disabling two-factor makes sign-in less secure. Confirm with your password to continue.
                  </Text>
                  <FormField
                    label="Account password"
                    value={twoFactorPassword}
                    onChangeText={setTwoFactorPassword}
                    colors={colors}
                    secureTextEntry
                    placeholder="Your password"
                  />
                  <ActionButton
                    label="Disable two-factor"
                    onPress={() => void handleDisableTwoFactor()}
                    loading={twoFactorBusy}
                    disabled={twoFactorBusy}
                    colors={colors}
                    tone="danger"
                  />
                  <ActionButton label="Back" onPress={resetTwoFactor} colors={colors} tone="ghost" />
                </>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Delete account modal */}
      <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={() => setDeleteOpen(false)}>
        <View style={styles.backdropCentered}>
          <View style={[styles.dialog, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.dialogIcon, { backgroundColor: colors.errorLight }]}>
              <Ionicons name="warning-outline" size={22} color={colors.error} />
            </View>
            <Text style={[styles.dialogTitle, { color: colors.textPrimary }]}>Delete your account?</Text>
            <Text style={[styles.dialogText, { color: colors.textMuted }]}>
              This anonymises your profile, progress and settings. This action cannot be undone.
            </Text>
            <FormField
              label="Password"
              value={deletePassword}
              onChangeText={setDeletePassword}
              colors={colors}
              secureTextEntry
              placeholder="Confirm with your password"
            />
            <ActionButton
              label="Delete account"
              onPress={() => void handleDeleteAccount()}
              loading={deleting}
              disabled={deleting}
              colors={colors}
              tone="danger"
            />
            <ActionButton label="Keep my account" onPress={() => setDeleteOpen(false)} colors={colors} tone="ghost" />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};
const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  headerButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 40,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  loadingText: {
    fontSize: 13,
  },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  errorRetry: {
    fontSize: 12,
    fontWeight: '700',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  field: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 2,
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  actionButton: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  avatarInitials: {
    fontSize: 24,
    fontWeight: '800',
  },
  avatarOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  avatarInfo: {
    flex: 1,
    gap: 3,
  },
  avatarName: {
    fontSize: 16,
    fontWeight: '700',
  },
  avatarSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  avatarActions: {
    flexDirection: 'row',
    gap: 10,
  },
  twoColumns: {
    flexDirection: 'row',
    gap: 10,
  },
  column: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  switchTextWrap: {
    flex: 1,
    gap: 2,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  switchSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  helperText: {
    fontSize: 12,
    lineHeight: 17,
  },
  statusRow: {
    flexDirection: 'row',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  linkIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkTextWrap: {
    flex: 1,
    gap: 2,
  },
  linkTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  linkSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  divider: {
    height: 1,
  },
  footerNote: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 12,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 8,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  sheetClose: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBody: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 12,
  },
  sheetText: {
    fontSize: 13,
    lineHeight: 19,
  },
  qrBox: {
    alignSelf: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
  },
  secretLabel: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  secretBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  secretText: {
    flex: 1,
    fontSize: 14,
    letterSpacing: 1.2,
    fontFamily: MONO,
  },
  codesBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  codeText: {
    fontSize: 14,
    letterSpacing: 1.5,
    fontFamily: MONO,
  },
  backdropCentered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  dialog: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  dialogIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  dialogText: {
    fontSize: 13,
    lineHeight: 19,
  },
});
