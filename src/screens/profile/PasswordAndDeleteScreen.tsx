import React, { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { cardShadow, getLedgerPalette } from '../../theme/ledger';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { RootStackParamList } from '../../navigation/types';
import { ApiError } from '../../api/client';
import { changePassword, deleteAccount } from '../../api/accountApi';
import { AccountSubScreen, Field, LedgerButton } from './accountUi';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

export const PasswordAndDeleteScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { isDark } = useTheme();
  const p = getLedgerPalette(isDark);
  const { logout } = useAuth();
  const { showError, showInfo, showSuccess } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);

  const hasMinLength = newPassword.length >= 8;
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canChangePassword =
    currentPassword.length > 0 && hasMinLength && passwordsMatch && !savingPassword;

  const handleChangePassword = useCallback(async () => {
    if (!canChangePassword) return;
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
  }, [canChangePassword, currentPassword, newPassword, showError, showSuccess]);

  const openDeleteModal = useCallback(() => {
    setDeletePassword('');
    setDeleteModalVisible(true);
  }, []);

  const closeDeleteModal = useCallback(() => {
    if (deleting) return;
    setDeleteModalVisible(false);
    setDeletePassword('');
  }, [deleting]);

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

  const handleDeleteAccount = useCallback(() => {
    if (deleting) return;
    if (!deletePassword) {
      showError('Enter your password to confirm.', 'Password required');
      return;
    }
    void runDeleteAccount();
  }, [deletePassword, deleting, runDeleteAccount, showError]);

  return (
    <AccountSubScreen
      title={'Password & Account Deletion'}
      subtitle={'Credentials and GDPR erasure'}
    >
      {/* Update password -------------------------------------------------- */}
      <View
        style={[
          styles.card,
          { backgroundColor: p.surface, borderColor: p.border },
          cardShadow(2, isDark),
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.iconCircle, { backgroundColor: p.signalTint }]}>
            <Ionicons name={'key-outline'} size={18} color={p.signal} />
          </View>
          <View style={styles.cardHeaderText}>
            <Text style={[styles.cardTitle, { color: p.textMain }]}>Update password</Text>
            <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
              You stay signed in on this device
            </Text>
          </View>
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

        <View style={styles.rules}>
          <View style={styles.ruleRow}>
            <Ionicons
              name={hasMinLength ? 'checkmark-circle' : 'ellipse-outline'}
              size={14}
              color={hasMinLength ? p.emerald : p.textMuted}
            />
            <Text style={[styles.ruleText, { color: p.textSecondary }]}>
              At least 8 characters
            </Text>
          </View>
          <View style={styles.ruleRow}>
            <Ionicons
              name={passwordsMatch ? 'checkmark-circle' : 'ellipse-outline'}
              size={14}
              color={passwordsMatch ? p.emerald : p.textMuted}
            />
            <Text style={[styles.ruleText, { color: p.textSecondary }]}>
              New password and confirmation match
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

      {/* Delete account --------------------------------------------------- */}
      <View
        style={[
          styles.card,
          { backgroundColor: p.dangerSurface, borderColor: p.dangerBorder },
          cardShadow(1, isDark),
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.iconCircle, { backgroundColor: p.roseTint }]}>
            <Ionicons name={'trash-outline'} size={18} color={p.rose} />
          </View>
          <View style={styles.cardHeaderText}>
            <Text style={[styles.cardTitle, { color: p.dangerText }]}>Delete account</Text>
            <Text style={[styles.cardSubtitle, { color: p.textSecondary }]}>
              Danger zone - cannot be undone
            </Text>
          </View>
        </View>

        <Text style={[styles.bodyText, { color: p.textSecondary }]}>
          Deleting anonymises your profile and unlinks every certificate. Sign-out follows
          automatically.
        </Text>

        <TouchableOpacity
          style={[styles.deleteButton, { backgroundColor: p.dangerButton }]}
          onPress={openDeleteModal}
          activeOpacity={0.85}
          accessibilityRole={'button'}
          accessibilityLabel={'Delete my account'}
        >
          <Ionicons name={'trash-outline'} size={17} color={'#FFFFFF'} />
          <Text style={styles.deleteButtonText}>Delete my account</Text>
        </TouchableOpacity>
      </View>

      <Text style={[styles.footer, { color: p.textMuted }]}>
        {'TMM Bangla Patente · Version 1.0.0'}
      </Text>

      {/* Delete confirmation modal ---------------------------------------- */}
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
            <View style={styles.modalWrap} pointerEvents={'box-none'}>
              <View
                style={[
                  styles.modalCard,
                  { backgroundColor: p.surface, borderColor: p.border },
                  cardShadow(3, isDark),
                ]}
              >
                <View style={styles.cardHeader}>
                  <View style={[styles.modalIcon, { backgroundColor: p.dangerSurface }]}>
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
                <View style={styles.modalActions}>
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
    </AccountSubScreen>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 14 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardHeaderText: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  cardSubtitle: { fontSize: 11, fontWeight: '500', marginTop: 2, lineHeight: 15 },
  iconCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  bodyText: { fontSize: 12, fontWeight: '500', lineHeight: 18 },
  rules: { gap: 6 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ruleText: { fontSize: 11, fontWeight: '500' },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 11,
  },
  deleteButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  footer: { textAlign: 'center', fontSize: 10.5, fontWeight: '500', marginTop: 4 },
  flex: { flex: 1 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(2, 6, 23, 0.55)',
  },
  modalWrap: { flex: 1, justifyContent: 'center', padding: 20 },
  modalCard: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 14 },
  modalIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  modalActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inlineCancel: { paddingHorizontal: 6, paddingVertical: 10 },
  inlineCancelText: { fontSize: 12, fontWeight: '700' },
  inlinePrimary: { flex: 1 },
});
