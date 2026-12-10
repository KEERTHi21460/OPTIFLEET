import React, { useEffect } from 'react';
import { X } from 'lucide-react';

const styles = {
  toastWrap: { position: 'fixed', top: '24px', right: '24px', zIndex: 1500 },
  toast: {
    minWidth: '320px',
    maxWidth: '420px',
    padding: '14px 18px',
    borderRadius: '14px',
    boxShadow: '0 18px 40px rgba(15, 23, 42, 0.18)',
    color: '#fff',
    fontSize: '14px',
    fontWeight: '600'
  },
  toastSuccess: { backgroundColor: '#166534' },
  toastError: { backgroundColor: '#b91c1c' },
  toastInfo: { backgroundColor: '#1F3A5F' },
  overlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1600,
    padding: '24px',
    boxSizing: 'border-box'
  },
  box: {
    width: '100%',
    maxWidth: '460px',
    backgroundColor: '#fff',
    borderRadius: '24px',
    boxShadow: '0 30px 65px rgba(15, 23, 42, 0.18)',
    overflow: 'hidden',
    border: '1px solid rgba(15, 23, 42, 0.08)'
  },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', borderBottom: '1px solid #e5e7eb' },
  title: { fontSize: '16px', fontWeight: '800', color: '#111827' },
  close: { border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280', display: 'flex', alignItems: 'center' },
  body: { padding: '20px 24px', fontSize: '14px', color: '#334155', lineHeight: 1.7 },
  footer: { padding: '0 24px 24px', display: 'flex', justifyContent: 'flex-end', gap: '12px' },
  btnPrimary: { display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', backgroundColor: '#1F3A5F', color: '#fff', border: 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold' },
  btnWhite: { padding: '12px 24px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold', color: '#64748b' }
};

const getTitle = (type) => {
  if (type === 'success') return 'Success';
  if (type === 'info') return 'Info';
  return 'Alert';
};

const getToastStyle = (type) => {
  if (type === 'success') return styles.toastSuccess;
  if (type === 'info') return styles.toastInfo;
  return styles.toastError;
};

export default function AppNotification({ notification, confirm, onClose, onCancelConfirm, onConfirm }) {
  useEffect(() => {
    if (!notification || notification.mode !== 'toast') return undefined;
    const timeoutId = setTimeout(onClose, 3000);
    return () => clearTimeout(timeoutId);
  }, [notification, onClose]);
  

  if (notification?.mode === 'toast') {
    return (
      <div style={styles.toastWrap}>
        <div style={{ ...styles.toast, ...getToastStyle(notification.type) }}>
          {notification.message}
        </div>
      </div>
    );
  }

  if (notification?.mode === 'modal') {
    return (
      <div style={styles.overlay} onClick={onClose}>
        <div style={styles.box} onClick={(e) => e.stopPropagation()}>
          <div style={styles.header}>
            <span style={styles.title}>{getTitle(notification.type)}</span>
            <button type="button" onClick={onClose} style={styles.close}>
              <X size={18} />
            </button>
          </div>
          <div style={styles.body}>{notification.message}</div>
          <div style={styles.footer}>
            <button type="button" style={styles.btnPrimary} onClick={onClose}>OK</button>
          </div>
        </div>
      </div>
    );
  }

  if (confirm) {
    return (
      <div style={styles.overlay} onClick={onCancelConfirm}>
        <div style={styles.box} onClick={(e) => e.stopPropagation()}>
          <div style={styles.header}>
            <span style={styles.title}>{confirm.title || 'Confirm'}</span>
            <button type="button" onClick={onCancelConfirm} style={styles.close}>
              <X size={18} />
            </button>
          </div>
          <div style={styles.body}>{confirm.message}</div>
          <div style={styles.footer}>
            <button type="button" style={styles.btnWhite} onClick={onCancelConfirm}>
              {confirm.cancelLabel || 'Cancel'}
            </button>
            <button
              type="button"
              style={{
                ...styles.btnPrimary,
                backgroundColor: confirm.variant === 'danger' ? '#dc2626' : '#1F3A5F'
              }}
              onClick={onConfirm}
            >
              {confirm.confirmLabel || 'Confirm'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
