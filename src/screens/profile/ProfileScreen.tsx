import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeContext';
import { LedgerPalette, cardShadow, getLedgerPalette } from '../../theme/ledger';
import { STUDY_LANGUAGE_LABELS, useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ApiError } from '../../api/client';
import { AccountProfile, getAccountProfile, removeAvatar, uploadAvatar } from '../../api/accountApi';
import { fetchReadinessPercent } from '../../api/progressApi';
import { useApiResource } from '../../hooks/useApiResource';
import { useQuizPreferences } from '../../hooks/useQuizPreferences';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type IoniconName = React.ComponentProps<typeof Ionicons>['name'];
type McIconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** Fixed app scope; every other dashboard metric is loaded live. */
const LICENCE_CATEGORY = 'Patente B';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Manual formatting (no Intl dependency): '2027-03-12' or ISO timestamp -> '12 Mar 2027'
const formatDate = (iso: string) => {
  const datePart = iso.slice(0, 10);
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d || !MONTHS[m - 1]) return iso;
  return d + ' ' + MONTHS[m - 1] + ' ' + y;
};

const getInitials = (name: string) => {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
  return initials || 'U';
};

/* -------------------------------------------------------------------------- */
/* Menu model                                                                 */
/* -------------------------------------------------------------------------- */

type ToneKey = 'signal' | 'emerald' | 'amber' | 'rose' | 'slate';

type IconSpec =
  | { set: 'ion'; name: IoniconName; tone: ToneKey }
  | { set: 'mci'; name: McIconName; tone: ToneKey };

interface MenuItem {
  key: string;
  icon: IconSpec;
  label: string;
  sub: string;
  value?: string;
  badge?: { text: string; tone: 'on' | 'off' };
  danger?: boolean;
  onPress: () => void;
}

interface MenuSection {
  key: string;
  title: string;
  items: MenuItem[];
}

const toneStyle = (p: LedgerPalette, tone: ToneKey) => {
  switch (tone) {
    case 'emerald':
      return { bg: p.emeraldTint, fg: p.emerald };
    case 'amber':
      return { bg: p.amberTint, fg: p.amber };
    case 'rose':
      return { bg: p.roseTint, fg: p.rose };
    case 'slate':
      return { bg: p.neutralTint, fg: p.textSecondary };
    default:
      return { bg: p.signalTint, fg: p.signal };
  }
};

/* -------------------------------------------------------------------------- */
/* Row                                                                        */
/* -------------------------------------------------------------------------- */

interface MenuRowProps {
  item: MenuItem;
  isLast: boolean;
  p: LedgerPalette;
}

const MenuRow = memo(({ item, isLast, p }: MenuRowProps) => {
  const tone = toneStyle(p, item.icon.tone);
  return (
    <Pressable
      onPress={item.onPress}
      style={({ pressed }) => [
        styles.menuRow,
        !isLast && { borderBottomWidth: 1, borderBottomColor: p.border },
        pressed && { backgroundColor: p.surfaceElevated },
      ]}
      accessibilityRole={'button'}
      accessibilityLabel={item.value ? item.label + ', ' + item.value : item.label}
    >
      <View style={[styles.menuIconCircle, { backgroundColor: tone.bg }]}>
        {item.icon.set === 'ion' ? (
          <Ionicons name={item.icon.name} size={18} color={tone.fg} />
        ) : (
          <MaterialCommunityIcons name={item.icon.name} size={19} color={tone.fg} />
        )}
      </View>

      <View style={styles.menuTextCol}>
        <View style={styles.menuTitleRow}>
          <Text
            style={[styles.menuTitle, { color: item.danger ? p.rose : p.textMain }]}
            numberOfLines={1}
          >
            {item.label}
          </Text>
          {item.badge ? (
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: item.badge.tone === 'on' ? p.emeraldTint : p.neutralTint },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  { color: item.badge.tone === 'on' ? p.emerald : p.textMuted },
                ]}
              >
                {item.badge.text}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.menuSub, { color: p.textMuted }]} numberOfLines={1}>
          {item.sub}
        </Text>
      </View>

      {item.value ? (
        <Text style={[styles.menuValue, { color: p.textMuted }]} numberOfLines={1}>
          {item.value}
        </Text>
      ) : null}

      <Ionicons name={'chevron-forward'} size={16} color={p.textMuted} style={styles.menuChevron} />
    </Pressable>
  );
});

MenuRow.displayName = 'MenuRow';

/* -------------------------------------------------------------------------- */
/* Screen                                                                     */
/* -------------------------------------------------------------------------- */

export const ProfileScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { isDark, mode, toggleTheme } = useTheme();
  const p = getLedgerPalette(isDark);
  const {
    user,
    entitlements,
    isAuthenticated,
    selectedLang,
    logout,
    refreshSession,
    applyAccountProfile,
    resendVerification,
  } = useAuth();
  const { showInfo, showConfirm, showError, showSuccess } = useToast();

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarSheetVisible, setAvatarSheetVisible] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [devModalVisible, setDevModalVisible] = useState(false);
  const tapCountRef = useRef(0);
  const lastTapTimeRef = useRef(0);

  // Canonical profile (GET /api/v1/account): real avatar, phone and 2FA flag.
  const loadAccount = useCallback(
    () => (isAuthenticated ? getAccountProfile() : Promise.resolve(null)),
    [isAuthenticated],
  );
  const loadReadiness = useCallback(
    () => (isAuthenticated ? fetchReadinessPercent() : Promise.resolve(null)),
    [isAuthenticated],
  );
  const account = useApiResource<AccountProfile | null>(loadAccount, { refetchOnFocus: true });
  const quizPrefs = useQuizPreferences();
  const readiness = useApiResource<number | null>(loadReadiness, { refetchOnFocus: true });
  const syncedProfileRef = useRef('');

  // Context wins right after an edit (applyAccountProfile), the API payload wins on load.
  const profile = isAuthenticated ? user ?? account.data : null;
  const avatarUri = avatarFailed ? null : profile?.avatar_url ?? null;
  const readinessLabel =
    typeof readiness.data === 'number' ? readiness.data + '% ready' : 'Not measured yet';
  const quizSummary =
    quizPrefs.preferences.questionsCount + ' Q · ' + quizPrefs.preferences.timeLimit + ' min';
  const twoFactorEnabled = Boolean(profile?.two_factor_enabled);
  const emailVerified = Boolean(profile?.email_verified);

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile?.avatar_url]);

  // Push the live account payload into the cached session so every screen agrees.
  useEffect(() => {
    const live = account.data;
    if (!live) return;
    const key = [
      live.id,
      live.first_name,
      live.last_name,
      live.email,
      live.phone ?? '',
      live.avatar_url ?? '',
      String(live.two_factor_enabled),
    ].join('|');
    if (syncedProfileRef.current === key) return;
    syncedProfileRef.current = key;
    void applyAccountProfile(live);
  }, [account.data, applyAccountProfile]);

  useFocusEffect(
    useCallback(() => {
      if (isAuthenticated) {
        void refreshSession();
      }
    }, [isAuthenticated, refreshSession]),
  );

  const handleVersionTap = useCallback(() => {
    const now = Date.now();
    if (now - lastTapTimeRef.current < 1600) {
      tapCountRef.current += 1;
    } else {
      tapCountRef.current = 1;
    }
    lastTapTimeRef.current = now;

    if (tapCountRef.current >= 13) {
      tapCountRef.current = 0;
      setDevModalVisible(true);
    }
  }, []);

  const comingSoon = useCallback(
    (title: string) => showInfo('This feature is coming soon.', title),
    [showInfo],
  );

  const uploadPickedAvatar = useCallback(
    async (uri: string) => {
      setAvatarBusy(true);
      try {
        const updated = await uploadAvatar(uri);
        await applyAccountProfile(updated);
        setAvatarFailed(false);
        void account.refresh();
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
    [account, applyAccountProfile, showError, showSuccess],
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
      setAvatarFailed(false);
      void account.refresh();
      showSuccess('Your profile photo has been removed.', 'Photo removed');
    } catch (err) {
      showError(
        err instanceof ApiError ? err.message : 'Could not remove the photo. Please try again.',
        'Remove failed',
      );
    } finally {
      setAvatarBusy(false);
    }
  }, [account, applyAccountProfile, avatarBusy, avatarUri, showError, showSuccess]);

  const handleResendEmail = useCallback(async () => {
    if (resendBusy) return;
    setResendBusy(true);
    try {
      const result = await resendVerification();
      if (result.ok) {
        showSuccess(result.message || 'Verification link sent to your inbox.', 'Check your email');
      } else {
        showError(result.error || 'Could not resend the verification email.', 'Resend failed');
      }
    } finally {
      setResendBusy(false);
    }
  }, [resendBusy, resendVerification, showError, showSuccess]);

  const handleLogout = useCallback(() => {
    showConfirm({
      title: 'Sign out',
      message: 'Are you sure you want to sign out of your account on this device?',
      confirmText: 'Sign out',
      cancelText: 'Cancel',
      onConfirm: async () => {
        await logout();
      },
    });
  }, [logout, showConfirm]);

  const studyLanguageLabel = STUDY_LANGUAGE_LABELS[selectedLang] || 'English';
  const licenceDaysLabel = entitlements?.is_active
    ? typeof entitlements.days_remaining === 'number'
      ? entitlements.days_remaining + ' days'
      : 'Active'
    : 'Free';
  const modeLabel = mode.charAt(0).toUpperCase() + mode.slice(1);

  const sections = useMemo<MenuSection[]>(
    () => [
      {
        key: 'learning',
        title: 'LEARNING',
        items: [
          {
            key: 'progress',
            icon: { set: 'ion', name: 'stats-chart', tone: 'emerald' },
            label: 'Learning progress',
            sub: 'Readiness score and chapter history',
            value: readiness.loading ? 'Loading...' : readinessLabel,
            onPress: () => navigation.navigate('MainTabs', { screen: 'Progress' }),
          },
          {
            key: 'quiz',
            icon: { set: 'mci', name: 'target', tone: 'slate' },
            label: 'Quiz settings',
            sub: 'Questions per test and timer',
            value: quizSummary,
            onPress: () => navigation.navigate('QuizSettings'),
          },
          {
            key: 'category',
            icon: { set: 'ion', name: 'car', tone: 'signal' },
            label: 'Licence category',
            sub: 'Italian category B theory',
            value: LICENCE_CATEGORY,
            onPress: () => navigation.navigate('QuizSettings'),
          },
          {
            key: 'driving',
            icon: { set: 'ion', name: 'car-sport', tone: 'signal' },
            label: 'Practical driving',
            sub: 'Foglio rosa and driving lessons',
            value: 'Lessons',
            onPress: () => navigation.navigate('MainTabs', { screen: 'PracticalDriving' }),
          },
        ] satisfies MenuItem[],
      },
      {
        key: 'app',
        title: 'APP PREFERENCES',
        items: [
          {
            key: 'language',
            icon: { set: 'ion', name: 'language', tone: 'signal' },
            label: 'Study language',
            sub: 'Questions and explanations',
            value: studyLanguageLabel,
            onPress: () => navigation.navigate('Language', { fromProfile: true }),
          },
          {
            key: 'appearance',
            icon: { set: 'ion', name: 'moon-outline', tone: 'slate' },
            label: 'Appearance',
            sub: 'Light, dark or follow the system',
            value: modeLabel,
            onPress: toggleTheme,
          },
          {
            key: 'offline',
            icon: { set: 'ion', name: 'download-outline', tone: 'slate' },
            label: 'Offline downloads',
            sub: 'Saved question packs',
            value: 'None yet',
            // Downloads manager ships with the offline pack phase.
            onPress: () => comingSoon('Offline downloads'),
          },
        ] satisfies MenuItem[],
      },
      {
        key: 'account',
        title: 'ACCOUNT AND SECURITY',
        items: (() => {
          const items: MenuItem[] = [
          {
            key: 'store',
            icon: { set: 'mci', name: 'crown-outline', tone: 'amber' },
            label: 'Store and licence key',
            sub: 'Full version, renewal and receipts',
            value: licenceDaysLabel,
            onPress: () => navigation.navigate('Paywall'),
          },
          {
            key: 'web',
            icon: { set: 'ion', name: 'qr-code-outline', tone: 'slate' },
            label: 'Login on web app',
            sub: 'Pair this device with the desktop app',
            // QR hand-off to the web app is planned with the sync phase.
            onPress: () => comingSoon('Login on web app'),
          },
          {
            key: 'form',
            icon: { set: 'ion', name: 'document-text-outline', tone: 'slate' },
            label: 'TT2112 form (PDF)',
            sub: 'Official form for the motor office',
            // PDF export needs Linking.openURL or expo-file-system + sharing.
            onPress: () => comingSoon('TT2112 form'),
          },
          {
            key: 'support',
            icon: { set: 'ion', name: 'help-circle-outline', tone: 'slate' },
            label: 'Support 24h',
            sub: 'Chat with the TMM team',
            onPress: () => navigation.navigate('SupportChat'),
          },
          isAuthenticated
            ? {
                key: 'logout',
                icon: { set: 'ion', name: 'log-out-outline', tone: 'rose' },
                label: 'Sign out',
                sub: 'End this device session',
                danger: true,
                onPress: handleLogout,
              }
            : {
                key: 'signin',
                icon: { set: 'ion', name: 'log-in-outline', tone: 'signal' },
                label: 'Sign in / Register',
                sub: 'Sync progress across devices',
                onPress: () => navigation.navigate('Auth', { initialMode: 'login' }),
              },
          ];
          if (isAuthenticated) {
            items.unshift({
              key: 'accountSettings',
              icon: { set: 'ion', name: 'shield-checkmark-outline', tone: 'signal' },
              label: 'Edit profile and security',
              sub: 'Photo, details, password and 2FA',
              badge: {
                text: twoFactorEnabled ? 'ENABLED' : 'OFF',
                tone: twoFactorEnabled ? 'on' : 'off',
              },
              onPress: () => navigation.navigate('AccountSettings'),
            });
          }
          return items;
        })(),
      },
    ],
    [
      navigation,
      modeLabel,
      toggleTheme,
      comingSoon,
      handleLogout,
      isAuthenticated,
      studyLanguageLabel,
      licenceDaysLabel,
      readiness.loading,
      readinessLabel,
      quizSummary,
      twoFactorEnabled,
    ],
  );

  const displayName = isAuthenticated
    ? profile?.name || (account.loading ? 'Loading profile...' : 'My account')
    : 'Guest learner';
  const initials = getInitials(isAuthenticated ? profile?.name || 'U' : 'Guest learner');

  const premiumLabel = !isAuthenticated
    ? 'Sign in to unlock the full version'
    : entitlements?.is_active && entitlements.expires_at
      ? 'Full version · until ' + formatDate(entitlements.expires_at)
      : entitlements?.is_active
        ? 'Full version' + (entitlements.plan ? ' · ' + entitlements.plan : '')
        : 'Get the full version';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: p.canvas }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View
          style={[
            styles.profileHeaderCard,
            cardShadow(2, isDark),
            { backgroundColor: p.surface, borderColor: p.border },
          ]}
        >
          <View style={styles.profileHeaderTop}>
            <TouchableOpacity
              style={styles.avatarWrapper}
              onPress={() => {
                if (isAuthenticated) setAvatarSheetVisible(true);
              }}
              activeOpacity={0.8}
              disabled={!isAuthenticated}
              accessibilityRole={'button'}
              accessibilityLabel={'Change profile photo'}
            >
              <View style={[styles.avatarMini, { backgroundColor: p.signal, borderColor: p.signalTintBorder }]}>
                {avatarUri ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={styles.avatarImage}
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  <Text style={styles.avatarMiniText}>{initials}</Text>
                )}
                {avatarBusy ? (
                  <View style={styles.avatarLoadingOverlay}>
                    <ActivityIndicator size={'small'} color={'#FFFFFF'} />
                  </View>
                ) : null}
              </View>
              {isAuthenticated ? (
                <View style={[styles.cameraBadge, { backgroundColor: p.signal, borderColor: p.surface }]}>
                  <Ionicons name={'camera'} size={11} color={'#FFFFFF'} />
                </View>
              ) : null}
            </TouchableOpacity>

            <View style={styles.profileHeaderInfo}>
              <View style={styles.profileNameRow}>
                <Text style={[styles.profileName, { color: p.textMain }]} numberOfLines={1}>
                  {displayName}
                </Text>
                <View style={[styles.tierPill, { backgroundColor: p.signalTint, borderColor: p.signalTintBorder }]}>
                  <Ionicons name={isAuthenticated ? 'school' : 'person'} size={10} color={p.signal} />
                  <Text style={[styles.tierText, { color: p.signal }]}>
                    {isAuthenticated ? 'STUDENT' : 'GUEST'}
                  </Text>
                </View>
              </View>

              <Text style={[styles.profileEmail, { color: p.textMuted }]} numberOfLines={1}>
                {isAuthenticated && profile
                  ? 'ID ' + profile.id + ' · ' + profile.email
                  : 'Progress saved on this device'}
              </Text>

              <View style={styles.profileStatusRow}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: isAuthenticated
                        ? emailVerified
                          ? p.emerald
                          : p.amber
                        : p.amber,
                    },
                  ]}
                />
                <Text style={[styles.profileStatusText, { color: p.textMuted }]}>
                  {isAuthenticated
                    ? emailVerified
                      ? 'Verified account'
                      : 'Email not verified'
                    : 'Guest mode'}
                </Text>
              </View>

              {isAuthenticated ? (
                <View style={styles.actionLinksRow}>
                  <TouchableOpacity
                    onPress={() => setAvatarSheetVisible(true)}
                    style={styles.editPhotoBtn}
                    activeOpacity={0.7}
                    disabled={avatarBusy}
                  >
                    <Ionicons name={'camera-outline'} size={12} color={p.signal} />
                    <Text style={[styles.editPhotoBtnText, { color: p.signal }]}>
                      {avatarUri ? 'Change photo' : 'Add photo'}
                    </Text>
                  </TouchableOpacity>
                  {!emailVerified ? (
                    <TouchableOpacity
                      onPress={() => void handleResendEmail()}
                      style={[styles.editPhotoBtn, styles.resendLink]}
                      activeOpacity={0.7}
                      disabled={resendBusy}
                    >
                      <Ionicons name={'mail-unread-outline'} size={12} color={p.amber} />
                      <Text style={[styles.editPhotoBtnText, { color: p.amber }]}>
                        {resendBusy ? 'Sending...' : 'Resend link'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.guestSignInBtn, { backgroundColor: p.signal }]}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('Auth', { initialMode: 'login' })}
                >
                  <Text style={styles.guestSignInBtnText}>Sign in / Create account</Text>
                  <Ionicons name={'arrow-forward'} size={15} color={'#FFFFFF'} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {isAuthenticated ? (
            <Pressable
              style={[
                styles.planPill,
                {
                  backgroundColor: entitlements?.is_active ? p.emeraldTint : p.amberTint,
                  borderColor: entitlements?.is_active ? p.signalTintBorder : p.border,
                },
              ]}
              onPress={() => navigation.navigate('Paywall')}
              accessibilityRole={'button'}
              accessibilityLabel={premiumLabel}
            >
              <MaterialCommunityIcons
                name={'crown-outline'}
                size={13}
                color={entitlements?.is_active ? p.emerald : p.amber}
              />
              <Text
                style={[styles.planPillText, { color: entitlements?.is_active ? p.emerald : p.amber }]}
                numberOfLines={1}
              >
                {premiumLabel}
              </Text>
              <Ionicons
                name={'chevron-forward'}
                size={14}
                color={entitlements?.is_active ? p.emerald : p.amber}
              />
            </Pressable>
          ) : null}
        </View>

        {account.error && !profile ? (
          <View
            style={[
              styles.errorCard,
              { backgroundColor: p.dangerTint, borderColor: p.dangerBorder },
            ]}
          >
            <Ionicons name={'cloud-offline-outline'} size={18} color={p.dangerText} />
            <View style={styles.errorBody}>
              <Text style={[styles.errorTitle, { color: p.dangerText }]}>Could not load your profile</Text>
              <Text style={[styles.errorText, { color: p.dangerText }]} numberOfLines={2}>
                {account.error}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => void account.refresh()}
              style={[styles.retryBtn, { backgroundColor: p.surface }]}
              accessibilityRole={'button'}
              accessibilityLabel={'Retry loading the profile'}
            >
              <Text style={[styles.retryText, { color: p.dangerText }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {sections.map((section) => (
          <View key={section.key} style={styles.section}>
            <Text style={[styles.groupHeading, { color: p.textMuted }]}>{section.title}</Text>
            <View style={[styles.menuGroup, { backgroundColor: p.surface, borderColor: p.border }]}>
              {section.items.map((item, index) => (
                <MenuRow
                  key={item.key}
                  item={item}
                  isLast={index === section.items.length - 1}
                  p={p}
                />
              ))}
            </View>
          </View>
        ))}

        <TouchableOpacity
          style={styles.versionContainer}
          onPress={handleVersionTap}
          activeOpacity={0.8}
          accessibilityRole={'button'}
          accessibilityLabel={'App version 1.0.0'}
        >
          <Text style={[styles.versionText, { color: p.textMuted }]}>
            TMM Bangla Patente · Version 1.0.0
          </Text>
          <Text style={[styles.copyrightText, { color: p.textMuted }]}>
            © 2026 TMM Driving School. All rights reserved.
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={avatarSheetVisible}
        transparent
        animationType={'fade'}
        onRequestClose={() => setAvatarSheetVisible(false)}
      >
        <View style={[styles.sheetOverlay, { backgroundColor: p.overlay }]}>
          <View
            style={[
              styles.sheetCard,
              cardShadow(3, isDark),
              { backgroundColor: p.surface, borderColor: p.border },
            ]}
          >
            <Text style={[styles.sheetTitle, { color: p.textMain }]}>Profile photo</Text>
            <Text style={[styles.sheetSubtitle, { color: p.textMuted }]}>
              Choose how you appear across the academy.
            </Text>

            <TouchableOpacity
              style={[styles.sheetOption, { borderBottomColor: p.border }]}
              onPress={() => void handlePickAvatar()}
              accessibilityRole={'button'}
              accessibilityLabel={'Choose a photo from the gallery'}
            >
              <Ionicons name={'images-outline'} size={18} color={p.signal} />
              <Text style={[styles.sheetOptionText, { color: p.textMain }]}>Choose from gallery</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sheetOption, { borderBottomColor: p.border }]}
              onPress={() => void handleTakeAvatar()}
              accessibilityRole={'button'}
              accessibilityLabel={'Take a new photo with the camera'}
            >
              <Ionicons name={'camera-outline'} size={18} color={p.signal} />
              <Text style={[styles.sheetOptionText, { color: p.textMain }]}>Take a photo</Text>
            </TouchableOpacity>

            {avatarUri ? (
              <TouchableOpacity
                style={[styles.sheetOption, { borderBottomColor: p.border }]}
                onPress={() => void handleRemoveAvatar()}
                accessibilityRole={'button'}
                accessibilityLabel={'Remove the profile photo'}
              >
                <Ionicons name={'trash-outline'} size={18} color={p.rose} />
                <Text style={[styles.sheetOptionText, { color: p.rose }]}>Remove photo</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[styles.sheetCancel, { backgroundColor: p.surfaceElevated }]}
              onPress={() => setAvatarSheetVisible(false)}
              accessibilityRole={'button'}
              accessibilityLabel={'Cancel'}
            >
              <Text style={[styles.sheetCancelText, { color: p.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={devModalVisible}
        transparent
        animationType={'fade'}
        onRequestClose={() => setDevModalVisible(false)}
      >
        <View style={[styles.devModalOverlay, { backgroundColor: p.overlay }]}>
          <View
            style={[
              styles.devModalCard,
              cardShadow(3, isDark),
              { backgroundColor: p.surface, borderColor: p.border },
            ]}
          >
            <View style={[styles.devBadge, { backgroundColor: p.signalTint }]}>
              <Ionicons name={'people-circle-outline'} size={28} color={p.signal} />
            </View>
            <Text style={[styles.devModalTitle, { color: p.textMain }]}>Engineering & Credits</Text>
            <Text style={[styles.devModalSubtitle, { color: p.textMuted }]}>Core Team & Architecture</Text>

            <View
              style={[
                styles.devInfoBox,
                { backgroundColor: p.canvas, borderColor: p.border },
              ]}
            >
              <View style={[styles.devAvatarPlaceholder, { backgroundColor: '#1E3A8A' }]}>
                <Text style={styles.devAvatarText}>AK</Text>
              </View>
              <View style={styles.devInfoBody}>
                <Text style={[styles.devName, { color: p.textMain }]}>Abdul Kader</Text>
                <Text style={[styles.devRole, { color: '#2563EB' }]}>Project Lead & Architect</Text>
                <Text style={[styles.devSub, { color: p.textMuted }]}>Technical Direction · Product</Text>
              </View>
            </View>

            <View
              style={[
                styles.devInfoBox,
                styles.devInfoBoxSpaced,
                { backgroundColor: p.canvas, borderColor: p.border },
              ]}
            >
              <View style={[styles.devAvatarPlaceholder, { backgroundColor: p.signal }]}>
                <Text style={styles.devAvatarText}>TS</Text>
              </View>
              <View style={styles.devInfoBody}>
                <Text style={[styles.devName, { color: p.textMain }]}>Tasnikur Sifat</Text>
                <Text style={[styles.devRole, { color: p.textSecondary }]}>
                  Lead Mobile Application Engineer
                </Text>
                <Text style={[styles.devSub, { color: p.textMuted }]}>React Native · Architecture · UI/UX</Text>
              </View>
            </View>

            <View style={styles.devMetaRow}>
              <Ionicons name={'sparkles'} size={14} color={p.signal} />
              <Text style={[styles.devMetaText, { color: p.textMuted }]}>
                Crafted with precision & passion
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.devCloseButton, { backgroundColor: p.textMain }]}
              onPress={() => setDevModalVisible(false)}
              activeOpacity={0.85}
            >
              <Text style={[styles.devCloseButtonText, { color: p.canvas }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

/* -------------------------------------------------------------------------- */
/* Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, flexGrow: 1 },
  profileHeaderCard: { borderRadius: 18, padding: 16, marginBottom: 20, borderWidth: 1 },
  profileHeaderTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarWrapper: { position: 'relative' },
  avatarMini: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarMiniText: { fontSize: 24, fontWeight: '800', color: '#FFFFFF' },
  avatarImage: { width: 58, height: 58, borderRadius: 29 },
  avatarLoadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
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
  profileHeaderInfo: { flex: 1, justifyContent: 'center' },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  profileName: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2, flexShrink: 1 },
  tierPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  tierText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  profileEmail: { fontSize: 12, marginTop: 3 },
  profileStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 3.5 },
  profileStatusText: { fontSize: 11, fontWeight: '600', letterSpacing: 0.2 },
  actionLinksRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  editPhotoBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  editPhotoBtnText: { fontSize: 11, fontWeight: '700' },
  resendLink: { marginLeft: 14 },
  guestSignInBtn: {
    marginTop: 10,
    height: 42,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  guestSignInBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  planPill: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  planPillText: { flex: 1, fontSize: 11, fontWeight: '700' },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 20,
  },
  errorBody: { flex: 1 },
  errorTitle: { fontSize: 12, fontWeight: '800' },
  errorText: { fontSize: 11, marginTop: 2, lineHeight: 15 },
  retryBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  retryText: { fontSize: 11, fontWeight: '800' },
  section: { marginBottom: 0 },
  groupHeading: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  menuGroup: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', marginBottom: 20 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  menuIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  menuTextCol: { flex: 1 },
  menuTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginRight: 4,
  },
  menuTitle: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  menuSub: { fontSize: 11, marginTop: 2 },
  menuValue: { fontSize: 11, fontWeight: '700', maxWidth: 96, textAlign: 'right' },
  menuChevron: { marginLeft: 8 },
  statusBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  statusBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  versionContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  versionText: { fontSize: 12, fontWeight: '600', letterSpacing: 0.3 },
  copyrightText: { fontSize: 11, marginTop: 3 },
  sheetOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheetCard: { width: '100%', maxWidth: 340, borderRadius: 20, padding: 24, borderWidth: 1 },
  sheetTitle: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  sheetSubtitle: { fontSize: 12, marginTop: 2, marginBottom: 14 },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  sheetOptionText: { flex: 1, fontSize: 13, fontWeight: '600' },
  sheetCancel: {
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  sheetCancelText: { fontSize: 13, fontWeight: '700' },
  devModalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  devModalCard: { width: '100%', maxWidth: 340, borderRadius: 20, padding: 24, borderWidth: 1 },
  devBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    alignSelf: 'center',
  },
  devModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  devModalSubtitle: { fontSize: 12, marginTop: 2, marginBottom: 16, textAlign: 'center' },
  devInfoBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
  },
  devInfoBoxSpaced: { marginTop: 10 },
  devInfoBody: { flex: 1 },
  devAvatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devAvatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  devName: { fontSize: 14, fontWeight: '800' },
  devRole: { fontSize: 11, fontWeight: '700', marginTop: 1 },
  devSub: { fontSize: 10, marginTop: 1 },
  devMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16 },
  devMetaText: { fontSize: 11, fontWeight: '600' },
  devCloseButton: {
    width: '100%',
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  devCloseButtonText: { fontSize: 14, fontWeight: '700' },
});

