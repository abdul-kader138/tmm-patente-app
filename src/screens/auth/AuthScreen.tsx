import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { ArrowLeft } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { getHeaderTopInset } from '../../utils/safeArea';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Auth'>;
type AuthRouteProp = RouteProp<RootStackParamList, 'Auth'>;
type AuthMode = 'login' | 'register' | 'two_factor';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AuthScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<AuthRouteProp>();
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const {
    signIn,
    submit2FAChallenge,
    register,
    requestPasswordReset,
    enterGuestMode,
    onboardingDone,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>(route.params?.initialMode === 'register' ? 'register' : 'login');

  // Shared / Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register extra fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [consent, setConsent] = useState(true);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  // 2FA state
  const [challengeToken, setChallengeToken] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');

  // Forgot password modal
  const [forgotVisible, setForgotVisible] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotFeedback, setForgotFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Submission & banners
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success' | 'warning'; text: string } | null>(null);

  useEffect(() => {
    if (route.params?.initialMode) {
      setMode(route.params.initialMode);
    }
  }, [route.params?.initialMode]);

  const palette = {
    bg: isDark ? '#0A0E18' : '#F5F7FB',
    card: isDark ? '#131A2A' : '#FFFFFF',
    border: isDark ? '#1E2740' : '#EAECF0',
    inputBg: isDark ? '#0F1524' : '#F8FAFC',
    inputBorder: isDark ? '#24304D' : '#E2E8F0',
    title: isDark ? '#FFFFFF' : '#0B1220',
    subtitle: isDark ? '#8E95A5' : '#64748B',
    label: isDark ? '#CBD5E1' : '#334155',
    placeholder: isDark ? '#64748B' : '#94A3B8',
    primary: isDark ? '#5B7CFF' : '#2D5BFF',
    tabBg: isDark ? '#0F1524' : '#EEF2F7',
    tabActiveBg: isDark ? '#1B2547' : '#FFFFFF',
    divider: isDark ? '#1E2740' : '#E2E8F0',
  };

  const navigateAfterAuth = () => {
    if (!onboardingDone) {
      navigation.navigate('Language');
    } else {
      navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
    }
  };

  const handleContinueAsGuest = async () => {
    await enterGuestMode();
    navigateAfterAuth();
  };

  const handleLoginSubmit = async () => {
    setBanner(null);
    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setBanner({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (!password) {
      setBanner({ type: 'error', text: 'Please enter your password.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await signIn(trimmedEmail, password);
      if (res.twoFactorRequired && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setTwoFactorCode('');
        setMode('two_factor');
        setBanner({
          type: 'warning',
          text: res.message || 'Enter the 6-digit verification code from your authenticator app.',
        });
        return;
      }

      if (!res.ok) {
        setBanner({
          type: res.emailUnverified ? 'warning' : 'error',
          text: res.error || 'Unable to sign in. Please check your credentials.',
        });
        return;
      }

      navigateAfterAuth();
    } finally {
      setSubmitting(false);
    }
  };

  const handle2FASubmit = async () => {
    setBanner(null);
    const trimmedCode = twoFactorCode.trim();
    if (trimmedCode.length < 6) {
      setBanner({ type: 'error', text: 'Enter your 6-digit authenticator or recovery code.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await submit2FAChallenge(challengeToken, trimmedCode);
      if (!res.ok) {
        setBanner({ type: 'error', text: res.error || 'Invalid two-factor verification code.' });
        return;
      }
      navigateAfterAuth();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async () => {
    setBanner(null);
    if (!firstName.trim() || !lastName.trim()) {
      setBanner({ type: 'error', text: 'Please enter both your first name and last name.' });
      return;
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      setBanner({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      setBanner({ type: 'error', text: 'Password must be at least 8 characters long.' });
      return;
    }
    if (password !== passwordConfirm) {
      setBanner({ type: 'error', text: 'Password confirmation does not match.' });
      return;
    }
    if (!consent) {
      setBanner({ type: 'error', text: 'You must accept the Terms of Service & Privacy Policy.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await register({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim(),
        phone: phone.trim() ? phone.trim() : null,
        password,
        password_confirmation: passwordConfirm,
        marketing_opt_in: marketingOptIn,
        consent: true,
        referral_code: referralCode.trim() ? referralCode.trim() : null,
      });

      if (!res.ok) {
        setBanner({ type: 'error', text: res.error || 'Registration failed.' });
        return;
      }

      setPassword('');
      setPasswordConfirm('');
      setMode('login');
      setBanner({
        type: 'success',
        text:
          res.message ||
          'Account created! A verification email has been sent. Verify your email, then sign in.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async () => {
    setForgotFeedback(null);
    if (!EMAIL_REGEX.test(forgotEmail.trim())) {
      setForgotFeedback({ type: 'error', text: 'Enter the email address associated with your account.' });
      return;
    }
    setForgotSending(true);
    try {
      const res = await requestPasswordReset(forgotEmail.trim());
      if (!res.ok) {
        setForgotFeedback({ type: 'error', text: res.error || 'Failed to send reset email.' });
      } else {
        setForgotFeedback({
          type: 'success',
          text: res.message || 'If registered, a password reset link has been sent to your email.',
        });
      }
    } finally {
      setForgotSending(false);
    }
  };

  const renderBanner = () => {
    if (!banner) return null;
    const tone =
      banner.type === 'success'
        ? {
            bg: isDark ? '#0C2B20' : '#ECFDF3',
            border: isDark ? '#155E44' : '#ABEFC6',
            fg: isDark ? '#34D399' : '#067647',
            icon: 'checkmark-circle' as const,
          }
        : banner.type === 'warning'
          ? {
              bg: isDark ? '#33220E' : '#FFFAEB',
              border: isDark ? '#784A12' : '#FEDF89',
              fg: isDark ? '#FBBF24' : '#B54708',
              icon: 'alert-circle' as const,
            }
          : {
              bg: isDark ? '#2D1618' : '#FEF3F2',
              border: isDark ? '#692329' : '#FECDCA',
              fg: isDark ? '#F97066' : '#B42318',
              icon: 'close-circle' as const,
            };

    return (
      <View style={[styles.bannerBox, { backgroundColor: tone.bg, borderColor: tone.border }]}>
        <Ionicons name={tone.icon} size={18} color={tone.fg} style={{ marginTop: 1 }} />
        <Text style={[styles.bannerText, { color: tone.fg }]}>{banner.text}</Text>
      </View>
    );
  };

  const statusBarOffset = getHeaderTopInset(insets, 14);

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      {/* Header */}
      <View style={[styles.headerBar, { paddingTop: statusBarOffset }]}>
        <TouchableOpacity
          style={[styles.backButton, { backgroundColor: palette.card, borderColor: palette.border }]}
          onPress={() => {
            if (mode === 'two_factor') {
              setMode('login');
              setBanner(null);
            } else if (navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Welcome');
            }
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={20} color={palette.title} strokeWidth={2} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.title, { color: palette.title }]}>
            {mode === 'two_factor'
              ? 'Two-factor check'
              : mode === 'register'
                ? 'Create your account'
                : 'Sign in to TMM Patente'}
          </Text>
          <Text style={[styles.subtitle, { color: palette.subtitle }]}>
            {mode === 'two_factor'
              ? 'Confirm your identity to finish signing in on this device.'
              : mode === 'register'
                ? 'Track your exam readiness, saved words, and video progress.'
                : 'Continue your Patente B preparation across all your devices.'}
          </Text>

          {mode !== 'two_factor' && (
            <View style={[styles.tabRow, { backgroundColor: palette.tabBg, borderColor: palette.border }]}>
              <TouchableOpacity
                style={[
                  styles.tabButton,
                  mode === 'login' && { backgroundColor: palette.tabActiveBg },
                ]}
                onPress={() => {
                  setMode('login');
                  setBanner(null);
                }}
                activeOpacity={0.85}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: mode === 'login' ? palette.primary : palette.subtitle },
                  ]}
                >
                  Sign In
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.tabButton,
                  mode === 'register' && { backgroundColor: palette.tabActiveBg },
                ]}
                onPress={() => {
                  setMode('register');
                  setBanner(null);
                }}
                activeOpacity={0.85}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: mode === 'register' ? palette.primary : palette.subtitle },
                  ]}
                >
                  Create Account
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {renderBanner()}

          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            {mode === 'two_factor' ? (
              <>
                <Text style={[styles.inputLabel, { color: palette.label }]}>Authentication Code</Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.inputBg,
                      borderColor: palette.inputBorder,
                      color: palette.title,
                      letterSpacing: 4,
                      fontSize: 18,
                      fontWeight: '700',
                      textAlign: 'center',
                    },
                  ]}
                  value={twoFactorCode}
                  onChangeText={setTwoFactorCode}
                  placeholder="123456"
                  placeholderTextColor={palette.placeholder}
                  keyboardType="number-pad"
                  maxLength={12}
                  autoFocus
                />

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: palette.primary, marginTop: 18 }]}
                  onPress={handle2FASubmit}
                  disabled={submitting}
                  activeOpacity={0.85}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Verify & Sign In</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : mode === 'login' ? (
              <>
                <Text style={[styles.inputLabel, { color: palette.label }]}>Email</Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.inputBg,
                      borderColor: palette.inputBorder,
                      color: palette.title,
                    },
                  ]}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={palette.placeholder}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                />

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 14 }]}>Password</Text>
                <View
                  style={[
                    styles.passwordWrap,
                    { backgroundColor: palette.inputBg, borderColor: palette.inputBorder },
                  ]}
                >
                  <TextInput
                    style={[styles.passwordInput, { color: palette.title }]}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter your password"
                    placeholderTextColor={palette.placeholder}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoComplete="password"
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((prev) => !prev)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={palette.subtitle}
                    />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.forgotLinkWrap}
                  onPress={() => {
                    setForgotEmail(email.trim());
                    setForgotFeedback(null);
                    setForgotVisible(true);
                  }}
                >
                  <Text style={[styles.forgotLinkText, { color: palette.primary }]}>Forgot password?</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                  onPress={handleLoginSubmit}
                  disabled={submitting}
                  activeOpacity={0.85}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Sign In</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.nameRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.inputLabel, { color: palette.label }]}>First name</Text>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: palette.inputBg,
                          borderColor: palette.inputBorder,
                          color: palette.title,
                        },
                      ]}
                      value={firstName}
                      onChangeText={setFirstName}
                      placeholder="Rahim"
                      placeholderTextColor={palette.placeholder}
                      autoCapitalize="words"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.inputLabel, { color: palette.label }]}>Last name</Text>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: palette.inputBg,
                          borderColor: palette.inputBorder,
                          color: palette.title,
                        },
                      ]}
                      value={lastName}
                      onChangeText={setLastName}
                      placeholder="Uddin"
                      placeholderTextColor={palette.placeholder}
                      autoCapitalize="words"
                    />
                  </View>
                </View>

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 14 }]}>Email</Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.inputBg,
                      borderColor: palette.inputBorder,
                      color: palette.title,
                    },
                  ]}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={palette.placeholder}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 14 }]}>
                  Phone (optional)
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.inputBg,
                      borderColor: palette.inputBorder,
                      color: palette.title,
                    },
                  ]}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+39 300 000 0000"
                  placeholderTextColor={palette.placeholder}
                  keyboardType="phone-pad"
                />

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 14 }]}>Password</Text>
                <View
                  style={[
                    styles.passwordWrap,
                    { backgroundColor: palette.inputBg, borderColor: palette.inputBorder },
                  ]}
                >
                  <TextInput
                    style={[styles.passwordInput, { color: palette.title }]}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Min. 8 characters"
                    placeholderTextColor={palette.placeholder}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity onPress={() => setShowPassword((prev) => !prev)}>
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={palette.subtitle}
                    />
                  </TouchableOpacity>
                </View>

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 14 }]}>
                  Confirm password
                </Text>
                <View
                  style={[
                    styles.passwordWrap,
                    { backgroundColor: palette.inputBg, borderColor: palette.inputBorder },
                  ]}
                >
                  <TextInput
                    style={[styles.passwordInput, { color: palette.title }]}
                    value={passwordConfirm}
                    onChangeText={setPasswordConfirm}
                    placeholder="Re-enter password"
                    placeholderTextColor={palette.placeholder}
                    secureTextEntry={!showConfirmPassword}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity onPress={() => setShowConfirmPassword((prev) => !prev)}>
                    <Ionicons
                      name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={palette.subtitle}
                    />
                  </TouchableOpacity>
                </View>

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 14 }]}>
                  Referral code (optional)
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.inputBg,
                      borderColor: palette.inputBorder,
                      color: palette.title,
                    },
                  ]}
                  value={referralCode}
                  onChangeText={setReferralCode}
                  placeholder="Optional code"
                  placeholderTextColor={palette.placeholder}
                  autoCapitalize="characters"
                />

                <TouchableOpacity
                  style={styles.checkRow}
                  onPress={() => setConsent((prev) => !prev)}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name={consent ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={consent ? palette.primary : palette.subtitle}
                  />
                  <Text style={[styles.checkLabel, { color: palette.label }]}>
                    I agree to the Terms of Service & Privacy Policy
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.checkRow}
                  onPress={() => setMarketingOptIn((prev) => !prev)}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name={marketingOptIn ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={marketingOptIn ? palette.primary : palette.subtitle}
                  />
                  <Text style={[styles.checkLabel, { color: palette.subtitle }]}>
                    Receive study tips and course updates by email
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: palette.primary, marginTop: 18 }]}
                  onPress={handleRegisterSubmit}
                  disabled={submitting}
                  activeOpacity={0.85}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Create Account</Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>

          <TouchableOpacity
            style={styles.guestButton}
            onPress={handleContinueAsGuest}
            activeOpacity={0.75}
            disabled={submitting}
          >
            <Text style={[styles.guestButtonText, { color: palette.subtitle }]}>
              Continue as Guest
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Forgot Password Modal */}
      <Modal
        visible={forgotVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setForgotVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setForgotVisible(false)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            onPress={() => {}}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: palette.title }]}>Reset Password</Text>
              <TouchableOpacity onPress={() => setForgotVisible(false)}>
                <Ionicons name="close" size={22} color={palette.subtitle} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.modalSub, { color: palette.subtitle }]}>
              Enter your registered email and we will send you a password reset link.
            </Text>

            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: palette.inputBg,
                  borderColor: palette.inputBorder,
                  color: palette.title,
                  marginTop: 14,
                },
              ]}
              value={forgotEmail}
              onChangeText={setForgotEmail}
              placeholder="you@example.com"
              placeholderTextColor={palette.placeholder}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            {forgotFeedback && (
              <Text
                style={[
                  styles.forgotFeedback,
                  { color: forgotFeedback.type === 'success' ? '#10B981' : '#EF4444' },
                ]}
              >
                {forgotFeedback.text}
              </Text>
            )}

            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: palette.primary, marginTop: 16 }]}
              onPress={handleForgotSubmit}
              disabled={forgotSending}
              activeOpacity={0.85}
            >
              {forgotSending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Send Reset Link</Text>
              )}
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerBar: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  title: {
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.6,
    lineHeight: 33,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 20,
  },
  tabRow: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    marginBottom: 16,
  },
  tabButton: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '700',
  },
  bannerBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
  },
  nameRow: {
    flexDirection: 'row',
    gap: 10,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  passwordWrap: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  passwordInput: {
    flex: 1,
    fontSize: 15,
    marginRight: 8,
  },
  forgotLinkWrap: {
    alignSelf: 'flex-end',
    marginTop: 10,
    marginBottom: 18,
  },
  forgotLinkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  checkLabel: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  primaryBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
  },
  guestButton: {
    alignSelf: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginTop: 8,
  },
  guestButtonText: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: 13,
    lineHeight: 19,
  },
  forgotFeedback: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    marginTop: 10,
  },
});
