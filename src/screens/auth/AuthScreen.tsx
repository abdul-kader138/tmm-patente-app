import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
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
import { useToast } from '../../context/ToastContext';
import { PhoneInputField, PhoneValue } from '../../components/PhoneInputField';
import { getHeaderTopInset } from '../../utils/safeArea';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Auth'>;
type AuthRouteProp = RouteProp<RootStackParamList, 'Auth'>;
type AuthMode = 'login' | 'register' | 'two_factor';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_PATTERN = /^[\p{L}\s'-]+$/u;

export const AuthScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<AuthRouteProp>();
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const { showError, showSuccess, showWarning } = useToast();
  const {
    signIn,
    submit2FAChallenge,
    register,
    requestPasswordReset,
    enterGuestMode,
    onboardingDone,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>(
    route.params?.initialMode === 'register' ? 'register' : 'login',
  );

  // Shared / Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register extra fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneValue, setPhoneValue] = useState<PhoneValue | null>(null);
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [showReferral, setShowReferral] = useState(false);
  const [consent, setConsent] = useState(true);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  // 2FA state
  const [challengeToken, setChallengeToken] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');

  // Forgot password modal
  const [forgotVisible, setForgotVisible] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSending, setForgotSending] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const forgotSendingRef = useRef(false);

  useEffect(() => {
    if (!forgotVisible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setForgotVisible(false);
      return true;
    });
    return () => sub.remove();
  }, [forgotVisible]);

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
    if (submittingRef.current || submitting) return;
    Keyboard.dismiss();

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      showWarning('Please enter a valid email address.', 'Invalid Email');
      return;
    }
    if (!password.trim()) {
      showWarning('Please enter your password.', 'Required Field');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await signIn(trimmedEmail, password);
      if (res.twoFactorRequired && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setTwoFactorCode('');
        setMode('two_factor');
        showWarning(
          res.message || 'Enter the 6-digit verification code from your authenticator app.',
          'Two-Factor Authentication',
        );
        return;
      }

      if (!res.ok) {
        if (res.emailUnverified) {
          showWarning(
            res.error || 'Please verify your email address before signing in. Check your inbox for the confirmation link.',
            'Email Verification Required',
          );
        } else {
          showError(res.error || 'Please check your credentials.', 'Sign In Failed');
        }
        return;
      }

      navigateAfterAuth();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handle2FASubmit = async () => {
    if (submittingRef.current || submitting) return;
    Keyboard.dismiss();

    const trimmedCode = twoFactorCode.trim();
    if (trimmedCode.length < 6) {
      showWarning('Enter your 6-digit authenticator or recovery code.', 'Verification Required');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await submit2FAChallenge(challengeToken, trimmedCode);
      if (!res.ok) {
        showError(res.error || 'Invalid two-factor verification code.', 'Verification Failed');
        return;
      }
      navigateAfterAuth();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async () => {
    if (submittingRef.current || submitting) return;
    Keyboard.dismiss();

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const firstLetters = (cleanFirst.match(/\p{L}/gu) ?? []).length;
    const lastLetters = (cleanLast.match(/\p{L}/gu) ?? []).length;

    if (firstLetters < 2) {
      showWarning('First name must contain at least 2 letters.', 'Invalid Name');
      return;
    }
    if (lastLetters < 2) {
      showWarning('Last name must contain at least 2 letters.', 'Invalid Name');
      return;
    }
    if (!NAME_PATTERN.test(cleanFirst) || !NAME_PATTERN.test(cleanLast)) {
      showWarning('First and last names can only contain alphabetic letters.', 'Invalid Name');
      return;
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      showWarning('Please enter a valid email address.', 'Invalid Email');
      return;
    }
    if (phone.trim() && phoneValue && !phoneValue.isValid) {
      showWarning(
        'Please enter a valid phone number for the selected country code.',
        'Invalid Phone',
      );
      return;
    }
    if (!password) {
      showWarning('Please enter a password.', 'Required Field');
      return;
    }
    if (!passwordConfirm) {
      showWarning('Please confirm your password.', 'Required Field');
      return;
    }
    if (password !== passwordConfirm) {
      showWarning(
        'The passwords do not match. Please ensure both passwords are identical.',
        'Password Mismatch',
      );
      return;
    }
    if (password.length < 8) {
      showWarning('Password must be at least 8 characters long.', 'Password Requirement');
      return;
    }
    if (!consent) {
      showWarning(
        'You must accept the Terms of Service & Privacy Policy to continue.',
        'Consent Required',
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await register({
        first_name: cleanFirst,
        last_name: cleanLast,
        email: cleanEmail,
        phone: phone.trim() || null,
        phone_country: phone.trim() ? phoneValue?.countryCode || null : null,
        password,
        password_confirmation: passwordConfirm,
        marketing_opt_in: marketingOptIn,
        consent: true,
        referral_code: referralCode.trim() ? referralCode.trim() : null,
      });

      if (!res.ok) {
        showError(res.error || 'Could not create account.', 'Registration Failed');
        return;
      }

      setPassword('');
      setPasswordConfirm('');
      setMode('login');
      showSuccess(
        res.message ||
          `We have sent a verification email to ${cleanEmail}. Please click the link to activate your account, then sign in.`,
        'Account Created',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async () => {
    if (forgotSendingRef.current || forgotSending) return;
    Keyboard.dismiss();
    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      showWarning('Please enter a valid email address.', 'Invalid Email');
      return;
    }

    forgotSendingRef.current = true;
    setForgotSending(true);
    try {
      const res = await requestPasswordReset(cleanEmail);
      if (!res.ok) {
        showError(res.error || 'Could not send reset link.', 'Error');
      } else {
        setForgotVisible(false);
        showSuccess(
          res.message || 'If an account exists, a password reset link was sent.',
          'Password Reset',
        );
      }
    } finally {
      forgotSendingRef.current = false;
      setForgotSending(false);
    }
  };

  const statusBarOffset = getHeaderTopInset(insets, 14);

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <View style={[styles.headerBar, { paddingTop: statusBarOffset }]}>
        <TouchableOpacity
          style={[styles.backButton, { backgroundColor: palette.card, borderColor: palette.border }]}
          onPress={() => {
            if (mode === 'two_factor') {
              setMode('login');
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
                ? 'Track exam readiness, saved words & video progress.'
                : 'Continue your Patente B preparation across all your devices.'}
          </Text>

          {mode !== 'two_factor' && (
            <View style={[styles.tabRow, { backgroundColor: palette.tabBg, borderColor: palette.border }]}>
              <TouchableOpacity
                style={[
                  styles.tabButton,
                  mode === 'login' && { backgroundColor: palette.tabActiveBg },
                ]}
                onPress={() => setMode('login')}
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
                onPress={() => setMode('register')}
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
                  style={[styles.primaryBtn, { backgroundColor: palette.primary, marginTop: 14 }]}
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
                  placeholder="name@email.com"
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
                      placeholder="First name"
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
                      placeholder="Last name"
                      placeholderTextColor={palette.placeholder}
                      autoCapitalize="words"
                    />
                  </View>
                </View>

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 10 }]}>Email</Text>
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
                  placeholder="name@email.com"
                  placeholderTextColor={palette.placeholder}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <PhoneInputField
                  label="Phone (optional)"
                  defaultCountry="IT"
                  value={phone}
                  onChangePhone={(val) => {
                    setPhoneValue(val);
                    setPhone(val.fullNumber);
                  }}
                />

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 10 }]}>Password</Text>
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

                <Text style={[styles.inputLabel, { color: palette.label, marginTop: 10 }]}>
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

                {!showReferral ? (
                  <TouchableOpacity
                    style={styles.referralToggle}
                    onPress={() => setShowReferral(true)}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="pricetag-outline" size={14} color={palette.primary} />
                    <Text style={[styles.referralToggleText, { color: palette.primary }]}>
                      Have a referral code?
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View style={{ marginTop: 10 }}>
                    <View style={styles.referralHeader}>
                      <Text style={[styles.inputLabel, { color: palette.label, marginBottom: 4 }]}>
                        Referral code (optional)
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          setReferralCode('');
                          setShowReferral(false);
                        }}
                      >
                        <Text style={[styles.referralHideText, { color: palette.subtitle }]}>
                          Hide
                        </Text>
                      </TouchableOpacity>
                    </View>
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
                      autoFocus
                    />
                  </View>
                )}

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
                  style={[styles.primaryBtn, { backgroundColor: palette.primary, marginTop: 14 }]}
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

      {/* Forgot Password Overlay (keeps root FloatingSnackbar visible above it) */}
      {forgotVisible && (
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
              placeholder="name@email.com"
              placeholderTextColor={palette.placeholder}
              keyboardType="email-address"
              autoCapitalize="none"
            />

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
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerBar: {
    paddingHorizontal: 20,
    paddingBottom: 4,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.6,
    lineHeight: 30,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    marginBottom: 12,
  },
  tabRow: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    marginBottom: 12,
  },
  tabButton: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
  },
  nameRow: {
    flexDirection: 'row',
    gap: 10,
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 4,
  },
  input: {
    height: 43,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14.5,
  },
  passwordWrap: {
    height: 43,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  passwordInput: {
    flex: 1,
    fontSize: 14.5,
    marginRight: 8,
  },
  referralToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    marginTop: 10,
    paddingVertical: 2,
  },
  referralToggleText: {
    fontSize: 13,
    fontWeight: '600',
  },
  referralHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  referralHideText: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  forgotLinkWrap: {
    alignSelf: 'flex-end',
    marginTop: 10,
    marginBottom: 14,
  },
  forgotLinkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  checkLabel: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
  },
  primaryBtn: {
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  guestButton: {
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginTop: 4,
  },
  guestButtonText: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    zIndex: 100,
    elevation: 10,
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
});
