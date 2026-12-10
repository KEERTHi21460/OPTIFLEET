import React, { useState, useEffect } from 'react';
import { Lock, Eye, EyeOff, ChevronRight } from 'lucide-react';
import useViewport from './useViewport';

export default function ResetPassword() {
  const { isMobile } = useViewport();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const token = new URLSearchParams(window.location.search).get('token');

  useEffect(() => {
    if (!token) {
      window.location.href = '/forgot-password';
    }
  }, [token]);

  if (!token) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (newPassword !== confirmPassword) {
      return setError('Passwords do not match.');
    }
    if (newPassword.length < 8) {
      return setError('Password must be at least 8 characters.');
    }

    const res = await fetch(`${process.env.REACT_APP_API_BASE_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });

    if (res.ok) {
      setDone(true);
    } else {
      const data = await res.json();
      setError(data.message || 'Invalid or expired link.');
    }
  };

  const styles = {
    container: {
      minHeight: '100vh', width: '100vw',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: isMobile ? '18px' : '32px',
      backgroundColor: '#0f172a',
      backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(0, 209, 255, 0.15) 0%, transparent 80%)',
      fontFamily: "'Inter', sans-serif",
    },
    card: {
      width: '100%', maxWidth: '430px', padding: isMobile ? '30px 20px' : '50px 40px',
      borderRadius: isMobile ? '22px' : '35px',
      backgroundColor: 'rgba(30, 41, 59, 0.7)',
      backdropFilter: 'blur(30px)',
      border: '1px solid rgba(255, 255, 255, 0.12)',
      boxShadow: '0 30px 60px -12px rgba(0,0,0,0.4), 0 18px 36px -18px rgba(0,209,255,0.2)',
      textAlign: 'center',
    },
    title: {
      color: '#ffffff', fontSize: '22px',
      fontWeight: '800', marginBottom: '8px',
    },
    subtitle: {
      color: '#94a3b8', fontSize: '13px', marginBottom: '30px',
    },
    label: {
      fontSize: '11px', fontWeight: '900', color: '#00D1FF',
      textTransform: 'uppercase', letterSpacing: '2px',
      marginBottom: '10px', display: 'block', textAlign: 'left',
    },
    inputGroup: { marginBottom: '14px' },
    input: {
      width: '100%', padding: '16px 16px 16px 54px',
      backgroundColor: 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(255,255,255,0.15)',
      borderRadius: '14px', color: '#ffffff',
      fontSize: '15px', outline: 'none',
      boxSizing: 'border-box',
    },
    icon: { position: 'absolute', left: '18px', color: '#00D1FF' },
    btn: {
      width: '100%', padding: '18px', marginTop: '20px',
      background: 'linear-gradient(135deg, #00D1FF 0%, #0066FF 100%)',
      color: '#ffffff', border: 'none', borderRadius: '14px',
      fontSize: '16px', fontWeight: '900', cursor: 'pointer',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      gap: '12px', textTransform: 'uppercase', letterSpacing: isMobile ? '1px' : '3px',
      boxShadow: '0 10px 30px rgba(0,209,255,0.3)',
    },
    error: {
      color: '#f87171', fontSize: '13px',
      marginTop: '12px', fontWeight: '600',
    },
    success: { color: '#ffffff' },
    link: { color: '#00D1FF', cursor: 'pointer', fontWeight: '700' },
  };

  return (
    <div style={styles.container}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;900&display=swap" rel="stylesheet" />
      <div style={styles.card}>
        {done ? (
          // ── Success state ──
          <div style={styles.success}>
            <p style={{ fontSize: '40px', marginBottom: '10px' }}>✅</p>
            <h2 style={styles.title}>Password Reset!</h2>
            <p style={styles.subtitle}>Your password has been updated successfully.</p>
            <button style={styles.btn} onClick={() => window.location.href = '/login'}>
              Back to Login <ChevronRight size={20} />
            </button>
          </div>
        ) : (
          // ── Form state ──
          <>
            <h2 style={styles.title}>Reset Password</h2>
            <p style={styles.subtitle}>Enter your new password below.</p>

            <form onSubmit={handleSubmit}>
              <div style={styles.inputGroup}>
                <label style={styles.label}>New Password</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Lock size={18} style={styles.icon} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    style={styles.input}
                    value={newPassword}
                    placeholder="Min. 8 characters"
                    onChange={(e) => setNewPassword(e.target.value)}
                    onFocus={(e) => e.target.style.borderColor = '#00D1FF'}
                    onBlur={(e) => e.target.style.borderColor = 'rgba(255,255,255,0.15)'}
                    required
                  />
                  <div onClick={() => setShowPassword(!showPassword)}
                    style={{ ...styles.icon, left: 'auto', right: '18px', cursor: 'pointer' }}>
                    {showPassword ? <Eye size={18} /> : <EyeOff size={18} />}
                  </div>
                </div>
              </div>

              <div style={styles.inputGroup}>
                <label style={styles.label}>Confirm Password</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Lock size={18} style={styles.icon} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    style={styles.input}
                    value={confirmPassword}
                    placeholder="Re-enter password"
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onFocus={(e) => e.target.style.borderColor = '#00D1FF'}
                    onBlur={(e) => e.target.style.borderColor = 'rgba(255,255,255,0.15)'}
                    required
                  />
                </div>
              </div>

              {error && <p style={styles.error}>{error}</p>}

              <button type="submit" style={styles.btn}>
                Reset Password <ChevronRight size={20} />
              </button>
            </form>

            <p style={{ marginTop: '20px', fontSize: '13px', color: '#94a3b8' }}>
              Remembered it?{' '}
              <span style={styles.link} onClick={() => window.location.href = '/login'}>
                Back to Login
              </span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
