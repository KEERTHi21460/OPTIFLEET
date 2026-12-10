import React, { useState } from 'react';
import { Mail, ChevronRight } from 'lucide-react';
import useViewport from './useViewport';

export default function ForgotPassword() {
  const { isMobile } = useViewport();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await fetch(`${process.env.REACT_APP_API_BASE_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      setSent(true); // Always show success (security best practice)
    } catch (err) {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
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
      color: '#94a3b8', fontSize: '13px',
      marginBottom: '30px', lineHeight: '1.6',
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
      background: loading
        ? 'rgba(255,255,255,0.1)'
        : 'linear-gradient(135deg, #00D1FF 0%, #0066FF 100%)',
      color: '#ffffff', border: 'none', borderRadius: '14px',
      fontSize: '16px', fontWeight: '900', cursor: loading ? 'not-allowed' : 'pointer',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      gap: '12px', textTransform: 'uppercase', letterSpacing: isMobile ? '1px' : '3px',
      boxShadow: '0 10px 30px rgba(0,209,255,0.3)',
      transition: 'all 0.3s ease',
    },
    error: {
      color: '#f87171', fontSize: '13px',
      marginTop: '12px', fontWeight: '600',
    },
    link: { color: '#00D1FF', cursor: 'pointer', fontWeight: '700' },
    successIcon: { fontSize: '40px', marginBottom: '10px' },
  };

  return (
    <div style={styles.container}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;900&display=swap" rel="stylesheet" />
      <div style={styles.card}>

        {sent ? (
          // ── Success State ──
          <>
            <p style={styles.successIcon}>📧</p>
            <h2 style={styles.title}>Check Your Email</h2>
            <p style={styles.subtitle}>
              If an account exists for <strong style={{ color: '#fff' }}>{email}</strong>,
              a password reset link has been sent. Check your inbox and spam folder.
            </p>
            <button
              style={styles.btn}
              onClick={() => window.location.pathname = '/'}
            >
              Back to Login <ChevronRight size={20} />
            </button>
          </>
        ) : (
          // ── Form State ──
          <>
            <p style={{ fontSize: '40px', marginBottom: '10px' }}>🔑</p>
            <h2 style={styles.title}>Forgot Password?</h2>
            <p style={styles.subtitle}>
              No worries! Enter your registered email and
              we'll send you a reset link.
            </p>

            <form onSubmit={handleSubmit}>
              <div style={styles.inputGroup}>
                <label style={styles.label}>Email Address</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Mail size={18} style={styles.icon} />
                  <input
                    type="email"
                    style={styles.input}
                    value={email}
                    placeholder="Enter your registered email"
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={(e) => e.target.style.borderColor = '#00D1FF'}
                    onBlur={(e) => e.target.style.borderColor = 'rgba(255,255,255,0.15)'}
                    required
                  />
                </div>
              </div>

              {error && <p style={styles.error}>{error}</p>}

              <button type="submit" style={styles.btn} disabled={loading}>
                {loading ? 'Sending...' : <>Send Reset Link <ChevronRight size={20} /></>}
              </button>
            </form>

            <p style={{ marginTop: '20px', fontSize: '13px', color: '#94a3b8' }}>
              Remembered it?{' '}
              <span
                style={styles.link}
                onClick={() => window.location.pathname = '/'}
              >
                Back to Login
              </span>
            </p>
          </>
        )}

      </div>
    </div>
  );
}
