import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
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
import { useTheme } from '../../theme/ThemeContext';
import { LedgerPalette, getLedgerPalette } from '../../theme/ledger';
import { RootStackParamList } from '../../navigation/types';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
export type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

/* -------------------------------------------------------------------------- */
/* Shared sub-screen shell                                                    */
/* -------------------------------------------------------------------------- */

interface AccountSubScreenProps {
  title: string;
  subtitle: string;
  badgeLabel?: string;
  badgeColor?: string;
  badgeBackground?: string;
  badgeBorderColor?: string;
  contentGap?: number;
  children: React.ReactNode;
}

export const AccountSubScreen: React.FC<AccountSubScreenProps> = ({
  title,
  subtitle,
  badgeLabel,
  badgeColor,
  badgeBackground,
  badgeBorderColor,
  contentGap = 14,
  children,
}) => {
  const navigation = useNavigation<NavigationProp>();
  const { isDark } = useTheme();
  const p = getLedgerPalette(isDark);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: p.canvas }]}
      edges={['top', 'left', 'right']}
    >
      <View
        style={[
          styles.headerBar,
          { backgroundColor: p.surface, borderBottomColor: p.border },
        ]}
      >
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
          <Text style={[styles.headerTitle, { color: p.textMain }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.headerSubtitle, { color: p.textSecondary }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        {badgeLabel ? (
          <View
            style={[
              styles.headerBadge,
              {
                backgroundColor: badgeBackground ?? p.surfaceElevated,
                borderColor: badgeBorderColor ?? p.border,
              },
            ]}
          >
            <Text style={[styles.headerBadgeText, { color: badgeColor ?? p.textMuted }]}>
              {badgeLabel}
            </Text>
          </View>
        ) : null}
      </View>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, { gap: contentGap }]}
          keyboardShouldPersistTaps={'handled'}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

/* -------------------------------------------------------------------------- */
/* Shared field                                                              */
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

export const Field: React.FC<FieldProps> = ({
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
      style={[styles.inputContainer, { backgroundColor: p.surface, borderColor: p.border }]}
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

/* -------------------------------------------------------------------------- */
/* Shared button                                                             */
/* -------------------------------------------------------------------------- */

interface LedgerButtonProps {
  label: string;
  onPress: () => void;
  p: LedgerPalette;
  loading?: boolean;
  disabled?: boolean;
  tone?: 'primary' | 'danger' | 'ghost';
  icon?: IoniconName;
}

export const LedgerButton: React.FC<LedgerButtonProps> = ({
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
  headerBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  headerBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  scrollContent: { padding: 16, paddingBottom: 40 },
  fieldGroup: { gap: 6 },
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
  eyeBtn: { padding: 4 },
  ledgerButton: {
    flexDirection: 'row',
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  buttonIcon: { marginTop: -1 },
  ledgerButtonText: { fontSize: 14, fontWeight: '800' },
});
