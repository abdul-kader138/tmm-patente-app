import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { PhoneInputField } from '../../components/PhoneInputField';
import { useTheme } from '../../theme/ThemeContext';
import { cardShadow, getLedgerPalette } from '../../theme/ledger';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApiResource } from '../../hooks/useApiResource';
import { ApiError } from '../../api/client';
import {
  AccountProfile,
  getAccountProfile,
  removeAvatar,
  updateAccountProfile,
  uploadAvatar,
} from '../../api/accountApi';
import { AccountSubScreen, Field, LedgerButton } from './accountUi';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PersonalInfoScreen: React.FC = () => {
  const { isDark } = useTheme();
  const p = getLedgerPalette(isDark);
  const { user, applyAccountProfile, resendVerification } = useAuth();
  const { showError, showInfo, showSuccess } = useToast();

  const {
    data: accountData,
    loading,
    error,
    refresh,
  } = useApiResource<AccountProfile>(getAccountProfile, { refetchOnFocus: false });

  const [firstName, setFirstName] = useState(user?.first_name ?? '');
  const [lastName, setLastName] = useState(user?.last_name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [marketingOptIn, setMarketingOptIn] = useState(Boolean(user?.marketing_opt_in));
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState(false);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarOverride, setAvatarOverride] = useState<string | null | undefined>(undefined);
  const syncedKeyRef = useRef('');

  const profile = accountData ?? user ?? null;
  const emailVerified = Boolean(user?.email_verified);
  const avatarUri = avatarFailed
    ? null
    : avatarOverride !== undefined
      ? avatarOverride
      : profile?.avatar_url ?? user?.avatar_url ?? null;
  const displayName =
    (firstName.trim() + ' ' + lastName.trim()).trim() || profile?.name || 'Your account';
  const initials =
    displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'U';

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

  const handleSaveProfile = useCallback(async () => {
    if (saving) return;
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
    setSaving(true);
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
      setSaving(false);
    }
  }, [
    applyAccountProfile,
    email,
    firstName,
    lastName,
    marketingOptIn,
    phone,
    refresh,
    saving,
    showError,
    showInfo,
    showSuccess,
    user?.email,
  ]);

  return (
    <AccountSubScreen
      title={'Personal Information'}
      subtitle={'Account profile & contact details'}
      badgeLabel={emailVerified ? 'VERIFIED' : 'PENDING'}
      badgeColor={emailVerified ? p.emerald : p.amber}
      badgeBackground={emailVerified ? p.emeraldTint : p.amberTint}
      badgeBorderColor={emailVerified ? p.emerald : p.amber}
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
            accessibilityLabel={'Retry loading the profile'}
          >
            <Text style={[styles.errorRetry, { color: p.dangerText }]}>RETRY</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading && !accountData ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size={'small'} color={p.signal} />
          <Text style={[styles.loadingText, { color: p.textMuted }]}>Loading your profile...</Text>
        </View>
      ) : null}

      {/* Profile photo ---------------------------------------------------- */}
      <View
        style={[
          styles.card,
          { backgroundColor: p.surface, borderColor: p.border },
          cardShadow(2, isDark),
        ]}
      >
        <View style={styles.identityRow}>
          <TouchableOpacity
            style={styles.avatarWrap}
            onPress={() => void handlePickAvatar()}
            disabled={avatarBusy}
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
              style={[styles.cameraBadge, { backgroundColor: p.signal, borderColor: p.surface }]}
            >
              <Ionicons name={'camera'} size={11} color={'#FFFFFF'} />
            </View>
          </TouchableOpacity>
          <View style={styles.identityInfo}>
            <Text style={[styles.identityName, { color: p.textMain }]} numberOfLines={1}>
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
              <Text style={[styles.identityId, { color: p.textMuted }]} numberOfLines={1}>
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
            onPress={() => void handlePickAvatar()}
            disabled={avatarBusy}
            activeOpacity={0.8}
            accessibilityRole={'button'}
            accessibilityLabel={'Choose a photo from the gallery'}
          >
            <Ionicons name={'images-outline'} size={15} color={p.signal} />
            <Text style={[styles.avatarActionText, { color: p.signal }]}>
              {avatarBusy ? 'Uploading...' : avatarUri ? 'Change photo' : 'Upload photo'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.avatarActionBtn,
              { borderColor: p.border, backgroundColor: p.surfaceElevated },
            ]}
            onPress={() => void handleTakeAvatar()}
            disabled={avatarBusy}
            activeOpacity={0.8}
            accessibilityRole={'button'}
            accessibilityLabel={'Take a photo with the camera'}
          >
            <Ionicons name={'camera-outline'} size={15} color={p.signal} />
            <Text style={[styles.avatarActionText, { color: p.signal }]}>Camera</Text>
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
            <Text style={[styles.avatarActionText, { color: p.rose }]}>Remove</Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.hintText, { color: p.textMuted }]}>
          Square images look best. Maximum 5 MB.
        </Text>
      </View>

      {/* Basic details ---------------------------------------------------- */}
      <View
        style={[
          styles.card,
          { backgroundColor: p.surface, borderColor: p.border },
          cardShadow(1, isDark),
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.iconCircle, { backgroundColor: p.signalTint }]}>
            <Ionicons name={'person-outline'} size={18} color={p.signal} />
          </View>
          <View style={styles.cardHeaderText}>
            <Text style={[styles.cardTitle, { color: p.textMain }]}>Basic details</Text>
            <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
              Shown on certificates and invoices
            </Text>
          </View>
        </View>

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
                style={[styles.verifiedTag, { backgroundColor: p.emeraldTint, borderColor: p.emerald }]}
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
            style={[styles.inputContainer, { backgroundColor: p.surface, borderColor: p.border }]}
          >
            <Ionicons name={'mail-outline'} size={18} color={p.textMuted} style={styles.fieldIcon} />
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
      </View>

      <LedgerButton
        label={'Save changes'}
        icon={'checkmark'}
        loading={saving}
        disabled={saving}
        onPress={() => void handleSaveProfile()}
        p={p}
      />
    </AccountSubScreen>
  );
};

const styles = StyleSheet.create({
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
  loadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadingText: { fontSize: 12, fontWeight: '500' },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 14 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarWrap: { position: 'relative' },
  avatarImage: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { fontSize: 22, fontWeight: '800' },
  avatarBusyOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 32,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityInfo: { flex: 1, gap: 4 },
  identityName: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  identityMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tierPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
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
  cardTitle: { fontSize: 15, fontWeight: '800' },
  cardSubtitle: { fontSize: 11, fontWeight: '500', marginTop: 2, lineHeight: 15 },
  iconCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  nameRow: { flexDirection: 'row', gap: 10 },
  nameField: { flex: 1 },
  fieldGroup: { gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inputLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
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
  marketingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 2 },
  marketingTextGroup: { flex: 1, gap: 2 },
  marketingTitle: { fontSize: 13, fontWeight: '700' },
  marketingSub: { fontSize: 11, fontWeight: '500', lineHeight: 15 },
});
