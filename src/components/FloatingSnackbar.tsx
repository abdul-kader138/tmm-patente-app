import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export type ToastType = 'error' | 'success' | 'info' | 'warning';

export interface ToastOptions {
  type?: ToastType;
  title?: string;
  message: string;
  duration?: number;
  confirmText?: string;
  cancelText?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
}

interface FloatingSnackbarProps {
  toast: ToastOptions | null;
  onDismiss: () => void;
}

/**
 * Centered animated pop-up dialog matching TMM Academy's FloatingSnackbar modal pattern,
 * themed for both Light and Dark modes.
 */
export const FloatingSnackbar: React.FC<FloatingSnackbarProps> = ({ toast, onDismiss }) => {
  const { isDark } = useTheme();
  const scale = useRef(new Animated.Value(0.88)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const isDismissingRef = useRef(false);

  useEffect(() => {
    if (toast) {
      isDismissingRef.current = false;
      scale.setValue(0.88);
      opacity.setValue(0);

      Animated.parallel([
        Animated.spring(scale, {
          toValue: 1,
          friction: 7,
          tension: 75,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [toast, opacity, scale]);

  const handleDismiss = useCallback(
    (callback?: () => void) => {
      if (isDismissingRef.current) return;
      isDismissingRef.current = true;

      Animated.parallel([
        Animated.timing(scale, {
          toValue: 0.92,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 140,
          useNativeDriver: true,
        }),
      ]).start(() => {
        isDismissingRef.current = false;
        onDismiss();
        callback?.();
      });
    },
    [onDismiss, opacity, scale],
  );

  useEffect(() => {
    if (!toast) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleDismiss(toast.onCancel);
      return true;
    });
    return () => sub.remove();
  }, [toast, handleDismiss]);

  if (!toast) return null;

  const defaultTitle = {
    error: 'Notice',
    success: 'Success',
    warning: 'Warning',
    info: 'Notice',
  }[toast.type || 'info'];

  const titleText = toast.title || defaultTitle;

  const palette = {
    cardBg: isDark ? '#131A2A' : '#FFFFFF',
    cardBorder: isDark ? '#1E293B' : '#E2E8F0',
    title: isDark ? '#FFFFFF' : '#0F172A',
    message: isDark ? '#94A3B8' : '#475569',
    cancelText: isDark ? '#94A3B8' : '#64748B',
    confirmBg: isDark ? '#5B7CFF' : '#2D5BFF',
  };

  return (
    <Animated.View style={[styles.backdrop, { opacity }]}>
      <TouchableWithoutFeedback onPress={() => handleDismiss(toast.onCancel)}>
        <View style={styles.backdropTouchArea} />
      </TouchableWithoutFeedback>

      <Animated.View
        style={[
          styles.dialogCard,
          {
            backgroundColor: palette.cardBg,
            borderColor: palette.cardBorder,
            transform: [{ scale }],
          },
        ]}
      >
        <Text style={[styles.title, { color: palette.title }]} numberOfLines={2}>
          {titleText}
        </Text>

        <Text style={[styles.message, { color: palette.message }]}>
          {toast.message}
        </Text>

        <View style={styles.buttonRow}>
          {Boolean(toast.cancelText) && (
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => handleDismiss(toast.onCancel)}
              activeOpacity={0.7}
            >
              <Text style={[styles.cancelButtonText, { color: palette.cancelText }]}>
                {toast.cancelText}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.confirmButton, { backgroundColor: palette.confirmBg }]}
            onPress={() => handleDismiss(toast.onConfirm)}
            activeOpacity={0.8}
          >
            <Text style={styles.confirmButtonText}>
              {toast.confirmText || 'OK'}
            </Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    zIndex: 999999,
    elevation: 999999,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  backdropTouchArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 310,
    borderRadius: 20,
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 22,
    borderWidth: Platform.OS === 'android' ? 1 : 0.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  message: {
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
    marginBottom: 22,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
  },
  cancelButton: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  cancelButtonText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  confirmButton: {
    paddingVertical: 9,
    paddingHorizontal: 22,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 70,
  },
  confirmButtonText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});
