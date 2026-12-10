import React, { useState } from 'react';
import { User, Lock, ChevronRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import AppNotification from './components/AppNotification';
import useViewport from './useViewport';

export default function Login({ onLoginSuccess }) {
  const { width, isMobile } = useViewport();
  const shouldStack = width <= 760;
  const isNarrowDesktop = width > 760 && width <= 1100;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Administrator');
  const [showPassword, setShowPassword] = useState(false);
  const [notification, setNotification] = useState(null);

  const showNotification = (message, type = 'error', mode = 'modal') => {
    setNotification({ message, type, mode });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const response = await fetch(`${process.env.REACT_APP_API_BASE_URL}/api/auth/login`,
 {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json();
      if (response.ok) {
        let dbRole = data.user.role.toLowerCase();
        let selectedRole = role === 'Administrator' ? 'admin' : 'user';
        const isMatch = (dbRole === selectedRole) || 
                        (dbRole === 'user' && selectedRole === 'user') || 
                        (dbRole === 'superadmin' && selectedRole === 'admin');

        if (isMatch) {
          const displayRole = dbRole === 'superadmin' ? 'Super Admin' : (dbRole === 'user' ? 'Client' : 'Admin');
          const userData = { 
            id: data.user.id, 
            username: data.user.username, 
            email: data.user.email || '', 
            phone: data.user.phone || '',
            role: dbRole, 
            displayRole, 
            client_id: data.user.client_id 
          };
          if (data.token) {
            localStorage.setItem('token', data.token);
          }
          localStorage.setItem('user', JSON.stringify(userData));
          onLoginSuccess(userData, data.token);
        } else {
          showNotification('Access Denied: Role mismatch.');
        }
      } else {
        showNotification(data.message || 'Invalid credentials.');
      }
    } catch (error) {
      showNotification('Network Error: Could not reach server.');
    }
  };

  const styles = {
    container: {
      minHeight: '100vh',
      width: '100vw',
      display: 'flex',
      flexDirection: shouldStack ? 'column' : 'row',
      backgroundColor: '#0f172a', // Lightened from #020617
      overflowY: 'auto',
      overflowX: 'hidden',
      fontFamily: "'Inter', sans-serif",
    },
    // LEFT SIDE: VISUALS
    imageSection: {
      flex: shouldStack ? '0 0 auto' : isNarrowDesktop ? '1 1 auto' : '1.3',
      minHeight: shouldStack ? (isMobile ? '220px' : '280px') : 'auto',
      minWidth: 0,
      backgroundImage: "url('/logo-bg.jpeg')",
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      padding: shouldStack ? '32px 24px' : '0 0 0 clamp(24px, 4vw, 70px)',
    },
    imageOverlay: {
      position: 'absolute',
      inset: 0,
      // Transition from light truck image to the lightened navy right panel
      background: 'linear-gradient(90deg, rgba(15, 23, 42, 0.2) 0%, rgba(15, 23, 42, 0.85) 75%, rgba(15, 23, 42, 1) 100%)',
      zIndex: 1,
    },
    // RIGHT SIDE: FORM AREA (Now lightened with a glow)
    formSection: {
      flex: shouldStack ? '1 0 auto' : isNarrowDesktop ? '0 0 clamp(360px, 40vw, 500px)' : '0.7',
      minWidth: 0,
      backgroundColor: '#0f172a', // Slate Navy (Lighter than before)
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      padding: isMobile ? '24px 16px 34px' : shouldStack ? '34px 24px' : isNarrowDesktop ? '24px clamp(14px, 2.4vw, 42px)' : '34px 24px',
      // Added a brighter radial "Light" source behind the card
      backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(0, 209, 255, 0.15) 0%, transparent 80%)',
    },
    brandBox: {
      zIndex: 10,
      color: 'white',
      position: 'relative',
    },
   optiTitle: {
      fontFamily: "'Syncopate', sans-serif",
      fontSize: isMobile ? '38px' : shouldStack ? '56px' : isNarrowDesktop ? 'clamp(42px, 5vw, 78px)' : '78px',
      fontWeight: '700',
      margin: '0',
      letterSpacing: isMobile ? '2px' : 'clamp(3px, 0.6vw, 8px)',
      textTransform: 'uppercase',
      lineHeight: '1',
      background: 'linear-gradient(to bottom, #ffffff 30%, #475569 100%)',
      WebkitBackgroundClip: 'text',
      WebkitTextFillColor: 'transparent',
    },
    tagline: {
      fontSize: isMobile ? '14px' : 'clamp(14px, 1.25vw, 18px)',
      color: '#ffffff',
      marginTop: '30px',
      lineHeight: '1.7',
      borderLeft: '4px solid #00D1FF',
      paddingLeft: '28px',
      letterSpacing: '1px',
      fontWeight: '600',
    },
    // LOGIN CARD
    card: {
      width: isNarrowDesktop || shouldStack ? '100%' : '430px',
      maxWidth: shouldStack ? '430px' : isNarrowDesktop ? 'min(430px, 100%)' : '430px',
      minWidth: 0,
      boxSizing: isNarrowDesktop || shouldStack ? 'border-box' : 'content-box',
      padding: isMobile ? '28px 20px' : shouldStack ? '50px 40px' : isNarrowDesktop ? 'clamp(28px, 3vw, 46px) clamp(22px, 2.4vw, 36px)' : '50px 40px',
      borderRadius: isMobile ? '22px' : '35px',
      backgroundColor: 'rgba(30, 41, 59, 0.7)', // Slightly lighter glass card
      backdropFilter: 'blur(30px)',
      border: '1px solid rgba(255, 255, 255, 0.12)',
      boxShadow: '0 30px 60px -12px rgba(0, 0, 0, 0.4), 0 18px 36px -18px rgba(0, 209, 255, 0.2)',
      textAlign: 'center',
      zIndex: 10,
    },
    logo: {
      width: isMobile ? '190px' : shouldStack ? '240px' : 'clamp(180px, 20vw, 240px)',
      marginBottom: '0px',
      filter: 'invert(1) hue-rotate(180deg) brightness(1.5)',
    },
    inputGroup: {
      textAlign: 'left',
      marginBottom: '14px',
    },
    label: {
      fontSize: '11px',
      fontWeight: '900',
      color: '#00D1FF',
      textTransform: 'uppercase',
      letterSpacing: '2px',
      marginBottom: '10px',
      display: 'block',
    },
    input: {
      width: '100%',
      padding: isMobile ? '14px 14px 14px 48px' : '16px 16px 16px 54px',
      boxSizing: 'border-box',
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
      border: '1px solid rgba(255, 255, 255, 0.15)',
      borderRadius: '14px',
      color: '#ffffff',
      fontSize: '15px',
      outline: 'none',
      transition: 'all 0.3s ease',
    },
    dropdown: {
        width: '100%',
        height: '42px', 
        padding: '0 16px 0 54px', 
        backgroundColor: 'rgba(255, 255, 255, 0.04)',
        border: '1px solid rgba(255, 255, 255, 0.15)',
        borderRadius: '14px',
        color: '#ffffff',
        fontSize: '14px',
        outline: 'none',
        appearance: 'none',
        cursor: 'pointer',
    },
    icon: {
      position: 'absolute',
      left: '18px',
      color: '#00D1FF',
    },
    loginBtn: {
      width: '100%',
      padding: '18px',
      marginTop: '30px',
      background: 'linear-gradient(135deg, #00D1FF 0%, #0066FF 100%)',
      color: '#ffffff',
      border: 'none',
      borderRadius: '14px',
      fontSize: '16px',
      fontWeight: '900',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '12px',
      textTransform: 'uppercase',
      letterSpacing: isMobile ? '1px' : '3px',
      boxShadow: '0 10px 30px rgba(0, 209, 255, 0.3)',
      transition: 'transform 0.2s ease',
    },
    footerLinks: {
        display: 'flex',
        justifyContent: 'center',
        marginTop: '35px',
        fontSize: '12px',
        color: '#94a3b8',
        gap: '20px',
        fontWeight: '600'
    }
  };

  return (
    <div style={styles.container}>
      <AppNotification notification={notification} onClose={() => setNotification(null)} />
      <link href="https://fonts.googleapis.com/css2?family=Syncopate:wght@400;700&family=Inter:wght@400;600;700;900&display=swap" rel="stylesheet" />
      
      <div style={styles.imageSection}>
        <div style={styles.imageOverlay}></div>
        <div style={styles.brandBox}>
          <h1 style={styles.optiTitle}>OptiFleet</h1>
          <p style={styles.tagline}>
            Smart Fleets, Flexible Costs.<br />
            IoT-Powered Tracking and Analytics.<br />
            Tailored to Your Scale.
          </p>
        </div>
      </div>

<div style={styles.formSection}>
        <div style={styles.card}>
          <a href="https://neogeoinfo.com/" target="_blank" rel="noopener noreferrer" style={{marginBottom: '40px', display: 'inline-block'}}>
            <img src="/neogeoinfo-logo2.png" alt="NeoGeo" style={styles.logo} />
          </a>
          
          <form onSubmit={handleSubmit}>
            <div style={styles.inputGroup}>
              <label style={styles.label}>Username</label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <User size={18} style={styles.icon} />
                <input
                  type="text"
                  style={styles.input}
                  value={username}
                  placeholder="Username"
                  onChange={(e) => setUsername(e.target.value)}
                  onFocus={(e) => e.target.style.borderColor = '#00D1FF'}
                  onBlur={(e) => e.target.style.borderColor = 'rgba(255, 255, 255, 0.15)'}
                />
              </div>
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>Password</label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Lock size={18} style={styles.icon} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  style={styles.input}
                  value={password}
                  placeholder="Password"
                  onChange={(e) => setPassword(e.target.value)}
                  onFocus={(e) => e.target.style.borderColor = '#00D1FF'}
                  onBlur={(e) => e.target.style.borderColor = 'rgba(255, 255, 255, 0.15)'}
                />
                <div onClick={() => setShowPassword(!showPassword)} style={{...styles.icon, left: 'auto', right: '18px', cursor: 'pointer'}}>
                  {showPassword ? <Eye size={18} /> : <EyeOff size={18} />}
                </div>
              </div>
            </div>

            <div style={styles.inputGroup}>
              <label style={styles.label}>Login As</label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <ShieldCheck size={18} style={styles.icon} />
                <select
                  style={styles.dropdown}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  <option value="Administrator" style={{background: '#0f172a'}}>Administrator</option>
                  <option value="User Portal" style={{background: '#0f172a'}}>User Portal</option>
                </select>
              </div>
            </div>

            <button 
              type="submit" 
              style={styles.loginBtn}
              onMouseOver={(e) => e.currentTarget.style.transform = 'translateY(-2px)'}
              onMouseOut={(e) => e.currentTarget.style.transform = 'translateY(0)'}
            >
              Login <ChevronRight size={20} />
            </button>
          </form>

          <p style={{ marginTop: '20px', fontSize: '13px', color: '#94a3b8', textAlign: 'center' }}>
            <span
              onClick={() => window.location.href = '/reset-password'}
              style={{ color: '#00D1FF', cursor: 'pointer', fontWeight: '600' }}
            >
              Forgot Password?
            </span>
          </p>

        </div>
      </div>

    </div>
  );
}
