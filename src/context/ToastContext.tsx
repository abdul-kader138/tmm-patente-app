import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { FloatingSnackbar, ToastOptions } from '../components/FloatingSnackbar';

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel?: () => void;
}

interface ToastContextValue {
  showToast: (options: ToastOptions) => void;
  showError: (message: string, title?: string, onConfirm?: () => void) => void;
  showSuccess: (message: string, title?: string, onConfirm?: () => void) => void;
  showInfo: (message: string, title?: string, onConfirm?: () => void) => void;
  showWarning: (message: string, title?: string, onConfirm?: () => void) => void;
  showConfirm: (options: ConfirmOptions) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

type GlobalToastRef = {
  show: (options: ToastOptions) => void;
  hide: () => void;
};

let globalToastRef: GlobalToastRef | null = null;

export const Toast = {
  show: (options: ToastOptions) => globalToastRef?.show(options),
  error: (message: string, title = 'Notice', onConfirm?: () => void) =>
    globalToastRef?.show({ type: 'error', message, title, onConfirm }),
  success: (message: string, title = 'Success', onConfirm?: () => void) =>
    globalToastRef?.show({ type: 'success', message, title, onConfirm }),
  info: (message: string, title = 'Notice', onConfirm?: () => void) =>
    globalToastRef?.show({ type: 'info', message, title, onConfirm }),
  warning: (message: string, title = 'Warning', onConfirm?: () => void) =>
    globalToastRef?.show({ type: 'warning', message, title, onConfirm }),
  confirm: (options: ConfirmOptions) =>
    globalToastRef?.show({
      title: options.title || 'Confirm',
      message: options.message,
      confirmText: options.confirmText || 'Confirm',
      cancelText: options.cancelText || 'Cancel',
      onConfirm: options.onConfirm,
      onCancel: options.onCancel,
    }),
  hide: () => globalToastRef?.hide(),
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeToast, setActiveToast] = useState<ToastOptions | null>(null);

  const hideToast = useCallback(() => {
    setActiveToast(null);
  }, []);

  const showToast = useCallback((options: ToastOptions) => {
    setActiveToast({ ...options });
  }, []);

  const showError = useCallback(
    (message: string, title = 'Notice', onConfirm?: () => void) => {
      showToast({ type: 'error', message, title, onConfirm });
    },
    [showToast],
  );

  const showSuccess = useCallback(
    (message: string, title = 'Success', onConfirm?: () => void) => {
      showToast({ type: 'success', message, title, onConfirm });
    },
    [showToast],
  );

  const showInfo = useCallback(
    (message: string, title = 'Notice', onConfirm?: () => void) => {
      showToast({ type: 'info', message, title, onConfirm });
    },
    [showToast],
  );

  const showWarning = useCallback(
    (message: string, title = 'Warning', onConfirm?: () => void) => {
      showToast({ type: 'warning', message, title, onConfirm });
    },
    [showToast],
  );

  const showConfirm = useCallback(
    (options: ConfirmOptions) => {
      showToast({
        title: options.title || 'Confirm',
        message: options.message,
        confirmText: options.confirmText || 'Confirm',
        cancelText: options.cancelText || 'Cancel',
        onConfirm: options.onConfirm,
        onCancel: options.onCancel,
      });
    },
    [showToast],
  );

  useEffect(() => {
    globalToastRef = {
      show: showToast,
      hide: hideToast,
    };
    return () => {
      globalToastRef = null;
    };
  }, [showToast, hideToast]);

  return (
    <ToastContext.Provider
      value={{
        showToast,
        showError,
        showSuccess,
        showInfo,
        showWarning,
        showConfirm,
        hideToast,
      }}
    >
      {children}
      <FloatingSnackbar toast={activeToast} onDismiss={hideToast} />
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextValue => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
