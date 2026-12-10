import React, { useState, useEffect, useCallback } from 'react';
import './App.css';
import Login from './Login';
import FleetDashboard from './FleetDashboard';
import UserManagement from './UserManagement';
import VehicleManagement from './VehicleManagement';
import DriverManagement from './DriverManagement';
import DeviceManagement from './DeviceManagement';
import AssociationManagement from './AssociationManagement';
import TripManagement from './TripManagement';
import ReportManagement from './ReportManagement';
import SuperAdminAnalytics from './SuperAdminAnalytics';
import ResetPassword from './ResetPassword';
import ForgotPassword from './ForgotPassword';
import useViewport from './useViewport';
import axios from 'axios';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { AboutUs, ContactUs, PrivacyPolicy } from './Infopages';
import DeviceSettings from './DeviceSettings';
import TripLiveTracking from './TripLiveTracking';
import {
  LayoutDashboard, Users, Map, LogOut, Menu,
  Truck, User, Smartphone, Link as LinkIcon,
  Info, Phone, ShieldCheck, BarChart2, BarChart3, Settings as SettingsIcon
} from 'lucide-react';

const AUTH_SESSION_URL = `${process.env.REACT_APP_API_BASE_URL}/api/auth/session`;
const TAB_PATHS = {
  dashboard: '/dashboard',
  analytics: '/superadmin-analytics',
  users: '/users',
  devices: '/devices',
  settings: '/settings',
  vehicles: '/vehicles',
  drivers: '/drivers',
  associations: '/associations',
  trips: '/trips',
  tracking: '/tracking',
  reports: '/reports',
  about: '/about-us',
  contact: '/contact-us',
  privacy: '/privacy-policy',
};

const pathToTab = (pathname) => {
  const entry = Object.entries(TAB_PATHS).find(([, path]) => pathname === path);
  return entry?.[0] || 'dashboard';
};

const clearStoredSession = () => {
  localStorage.removeItem('isLoggedIn');
  localStorage.removeItem('userData');
  localStorage.removeItem('userRole');
  localStorage.removeItem('activeTab');
  localStorage.removeItem('user');
  localStorage.removeItem('token');
};

export default function App() {
  const { width, isMobile } = useViewport();
  const location = useLocation();
  const navigate = useNavigate();
  const isCompactShell = width <= 760;
  // 1. INITIALIZE STATE FROM LOCALSTORAGE
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    return localStorage.getItem('isLoggedIn') === 'true';
  });

  const [userData, setUserData] = useState(() => {
    const saved = localStorage.getItem('userData');
    return saved ? JSON.parse(saved) : null;
  });

  const [userRole, setUserRole] = useState(() => {
    return localStorage.getItem('userRole') || '';
  });

  const activeTab = pathToTab(location.pathname);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isLoading, setIsLoading] = useState(true); // Added to prevent flicker
  const [showProfile, setShowProfile] = useState(false);

  const expireSession = useCallback(() => {
    clearStoredSession();
    setIsLoggedIn(false);
    setUserData(null);
    setUserRole('');
    setShowProfile(false);
  }, []);

  const validateCurrentSession = useCallback(async (user) => {
    if (!user?.id || !user?.username || !user?.role) return false;

    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(AUTH_SESSION_URL, {
        id: user.id,
        username: user.username,
        role: user.role,
        client_id: user.client_id ?? null
      }, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });

      return res.data?.valid === true;
    } catch (error) {
      return false;
    }
  }, []);

  // 2. EFFECT TO HANDLE INITIAL LOAD
  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      const loggedIn = localStorage.getItem('isLoggedIn') === 'true';

      if (loggedIn) {
        let savedUser = null;

        try {
          const saved = localStorage.getItem('userData');
          savedUser = saved ? JSON.parse(saved) : null;
        } catch (error) {
          savedUser = null;
        }

        const isValid = await validateCurrentSession(savedUser);

        if (cancelled) return;

        if (isValid) {
          setIsLoggedIn(true);
          setUserData(savedUser);
          setUserRole(localStorage.getItem('userRole'));
        } else {
          expireSession();
        }
      }

      if (!cancelled) setIsLoading(false);
    };

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, [expireSession, validateCurrentSession]);
useEffect(() => {
  localStorage.setItem('activeTab', activeTab);
}, [activeTab]);

useEffect(() => {
  if (!isLoggedIn || !userData) return undefined;

  let cancelled = false;

  const checkSession = async () => {
    const isValid = await validateCurrentSession(userData);
    if (!cancelled && !isValid) {
      expireSession();
    }
  };

  const intervalId = setInterval(checkSession, 30000);
  window.addEventListener('focus', checkSession);

  return () => {
    cancelled = true;
    clearInterval(intervalId);
    window.removeEventListener('focus', checkSession);
  };
}, [expireSession, isLoggedIn, userData, validateCurrentSession]);

  // 3. UPDATED LOGIN HANDLER
  const handleLogin = (user, token) => {
  if (user) {
    console.log('User object from API:', user); // ADD THIS LINE
    if (token) {
      localStorage.setItem('token', token);
    }
    const normalizedUser = {
      ...user,
      email: user.email || user.user_email || user.email_id || '',
      phone: user.phone || user.phone_number || user.phoneNumber || user.mobile || ''
    };

    localStorage.setItem('isLoggedIn', 'true');
    localStorage.setItem('userData', JSON.stringify(normalizedUser));
    localStorage.setItem('userRole', normalizedUser.role);

    setUserData(normalizedUser);
    setUserRole(normalizedUser.role);
    setIsLoggedIn(true);
    navigate(TAB_PATHS.dashboard, { replace: true });
  }
};


 // 4. UPDATED LOGOUT HANDLER
  const handleLogout = () => {
    expireSession();
    navigate('/', { replace: true });
  };

  // Check path first before anything else
  const path = location.pathname;
  if (path === '/forgot-password') return <ForgotPassword />;
  if (path === '/reset-password') return <ResetPassword />;

  // Prevent showing anything while we check the storage
  if (isLoading) {
    return <div style={{display:'flex', height:'100vh', justifyContent:'center', alignItems:'center'}}>Loading...</div>;
  }

  if (!isLoggedIn) {
    if (path !== '/login') return <Navigate to="/login" replace />;
    return <Login onLoginSuccess={handleLogin} />;
  }

  if (path === '/login') {
    return <Navigate to={TAB_PATHS.dashboard} replace />;
  }

  // Helper flags for role checking
  const isAdmin = userRole && userRole.toLowerCase() === 'admin';
  const isSuperAdmin = userRole && userRole.toLowerCase() === 'superadmin';
  const isClient = userRole && userRole.toLowerCase() === 'user';
  const canAccessAdminManagement = isAdmin || isSuperAdmin;
  const canAccessFleetManagement = isAdmin || isSuperAdmin || isClient;
  const canAccessSettings = isAdmin || isSuperAdmin;
  const goToTab = (tab) => navigate(TAB_PATHS[tab] || TAB_PATHS.dashboard);
  const footerInfoItems = [
    { key: 'about', label: 'About Us', icon: Info },
    { key: 'contact', label: 'Contact Us', icon: Phone },
    { key: 'privacy', label: 'Privacy Policy', icon: ShieldCheck },
    ...(canAccessSettings ? [{ key: 'settings', label: 'Device Settings', icon: SettingsIcon }] : []),
  ];

  const COLORS = {
    navy900: '#14233A',
    navy700: '#1F3A5F',
    navy500: '#3D5A80',
    sky100: '#EEF3FA',
    canvas: '#F7F8FA',
    ink: '#1B2430',
    inkMuted: '#6B7686',
    line: '#E4E7EC',
    white: '#FFFFFF',
    amber500: '#F0A33C',
  };

  const styles = {
    layout: { display: 'flex', flexDirection: isCompactShell ? 'column' : 'row', height: '100vh', width: '100vw', overflow: 'hidden', backgroundColor: COLORS.canvas, fontFamily: "'Inter', system-ui, sans-serif" },
    sidebar: {
      width: isCompactShell ? '100%' : (isSidebarOpen ? '264px' : '80px'),
      minHeight: isCompactShell ? 'auto' : '100vh',
      backgroundColor: COLORS.navy900,
      color: COLORS.white,
      display: 'flex', flexDirection: 'column', transition: 'width 0.25s ease',
      position: 'relative', zIndex: 100,
      borderRight: isCompactShell ? 'none' : `1px solid rgba(255,255,255,0.06)`,
      borderBottom: isCompactShell ? `1px solid rgba(255,255,255,0.06)` : 'none',
      height: isCompactShell ? 'auto' : '100vh',
    },
    logoArea: { padding: isCompactShell ? '14px 16px' : '22px 20px', display: 'flex', alignItems: 'center', justifyContent: isSidebarOpen || isCompactShell ? 'space-between' : 'center', borderBottom: '1px solid rgba(255,255,255,0.06)', marginBottom: isCompactShell ? '4px' : '12px' },
    logoText: { fontSize: '19px', fontWeight: '800', letterSpacing: '-0.02em', display: isSidebarOpen || isCompactShell ? 'flex' : 'none', alignItems: 'center', gap: '8px' },
    logoDot: { width: '9px', height: '9px', borderRadius: '50%', backgroundColor: COLORS.amber500, flexShrink: 0 },
    menuButton: { cursor: 'pointer', color: 'rgba(255,255,255,0.75)', padding: '6px', borderRadius: '8px', backgroundColor: 'transparent', border: 'none', display: 'flex', transition: 'background-color 0.15s ease' },
    nav: { flex: 1, padding: isCompactShell ? '6px 10px 10px' : '4px 12px', overflowY: isCompactShell ? 'hidden' : 'auto', overflowX: isCompactShell ? 'auto' : 'hidden', scrollbarWidth: 'none', msOverflowStyle: 'none', display: isCompactShell ? 'flex' : 'block', gap: isCompactShell ? '6px' : 0 },
    navItem: (active) => ({
      display: 'flex', alignItems: 'center', justifyContent: isSidebarOpen || isCompactShell ? 'flex-start' : 'center',
      gap: isCompactShell ? '8px' : '13px', padding: isCompactShell ? '9px 12px' : '11px 14px', borderRadius: '10px', cursor: 'pointer', marginBottom: isCompactShell ? 0 : '2px',
      backgroundColor: active ? 'rgba(255,255,255,0.08)' : 'transparent',
      fontWeight: active ? '600' : '500', color: active ? COLORS.white : 'rgba(255,255,255,0.6)',
      whiteSpace: 'nowrap', flexShrink: 0, position: 'relative', transition: 'background-color 0.15s ease, color 0.15s ease',
      fontSize: '14px'
    }),
    navIndicator: { position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)', width: '3px', height: '18px', borderRadius: '0 3px 3px 0', backgroundColor: COLORS.amber500 },
    navLabel: { display: isSidebarOpen || (isCompactShell && !isMobile) ? 'block' : 'none', whiteSpace: 'nowrap' },
    sidebarFooter: { padding: isCompactShell ? '8px 12px 12px' : '14px 12px', borderTop: '1px solid rgba(255,255,255,0.06)', display: isCompactShell ? 'flex' : 'block', alignItems: 'center', justifyContent: 'space-between', gap: '10px' },
    footerInfoLinks: { display: 'flex', alignItems: 'center', justifyContent: isSidebarOpen || isCompactShell ? 'space-between' : 'center', gap: '8px', width: isSidebarOpen || isCompactShell ? '100%' : 'auto', marginBottom: isCompactShell ? 0 : '10px', padding: isCompactShell ? 0 : '0 6px 10px', borderBottom: isCompactShell ? 'none' : '1px solid rgba(255,255,255,0.06)' },
    footerInfoItem: (active) => ({
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '34px',
      height: '34px',
      padding: 0,
      borderRadius: '9px',
      cursor: 'pointer',
      color: active ? COLORS.white : 'rgba(255,255,255,0.62)',
      backgroundColor: active ? 'rgba(255,255,255,0.08)' : 'transparent',
      fontSize: '13px',
      fontWeight: active ? 700 : 600,
      flexShrink: 0,
      whiteSpace: 'nowrap',
      transition: 'background-color 0.15s ease, color 0.15s ease'
    }),
    profileSection: { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: 0, padding: '6px', borderRadius: '10px', transition: 'background-color 0.15s ease' },
    profileText: { display: isSidebarOpen || isCompactShell ? 'flex' : 'none', flexDirection: 'column', overflow: 'hidden', minWidth: 0, flex: 1 },
    profileLogoutButton: {
      width: '34px',
      height: '34px',
      borderRadius: '9px',
      border: '1px solid rgba(255,255,255,0.08)',
      backgroundColor: 'rgba(255,255,255,0.04)',
      color: 'rgba(255,255,255,0.72)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      cursor: 'pointer',
      flexShrink: 0,
      transition: 'background-color 0.15s ease, color 0.15s ease'
    },
    avatar: { width: '34px', height: '34px', borderRadius: '9px', backgroundColor: COLORS.navy500, color: COLORS.white, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700', fontSize: '15px', flexShrink: 0 },
    mainContent: { flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', backgroundColor: COLORS.canvas }
  };

  const navHover = (e, entering) => {
    e.currentTarget.style.backgroundColor = entering ? 'rgba(255,255,255,0.06)' : (e.currentTarget.dataset.active === 'true' ? 'rgba(255,255,255,0.08)' : 'transparent');
  };

  return (
    <div style={styles.layout}>
      <div style={styles.sidebar}>
        <div style={styles.logoArea}>
          <div style={styles.logoText}>OptiFleet</div>
          <button style={styles.menuButton} onClick={() => setIsSidebarOpen(!isSidebarOpen)}>
            <Menu size={24} />
          </button>
        </div>
        
        <div style={styles.nav} className="sidebar-nav">
          <div style={styles.navItem(activeTab === 'dashboard')} onClick={() => goToTab('dashboard')}>
            <LayoutDashboard size={22}/>
            <span style={styles.navLabel}>Dashboard</span>
          </div>

          {isSuperAdmin && (
            <div style={styles.navItem(activeTab === 'analytics')} onClick={() => goToTab('analytics')}>
              <BarChart3 size={22}/>
              <span style={styles.navLabel}>Analytics</span>
            </div>
          )}
          
          {canAccessAdminManagement && (
            <>
              <div style={styles.navItem(activeTab === 'users')} onClick={() => goToTab('users')}>
                <Users size={22}/>
                <span style={styles.navLabel}>User Management</span>
              </div>
              <div style={styles.navItem(activeTab === 'devices')} onClick={() => goToTab('devices')}>
                <Smartphone size={22}/>
                <span style={styles.navLabel}>Device Management</span>
              </div>
            </>
          )}

           {canAccessFleetManagement && (
            <>
              <div style={styles.navItem(activeTab === 'vehicles')} onClick={() => goToTab('vehicles')}>
                <Truck size={22}/>
                <span style={styles.navLabel}>Vehicle Management</span>
              </div>
              <div style={styles.navItem(activeTab === 'drivers')} onClick={() => goToTab('drivers')}>
                <User size={22}/>
                <span style={styles.navLabel}>Driver Management</span>
              </div>
              <div style={styles.navItem(activeTab === 'associations')} onClick={() => goToTab('associations')}>
                <LinkIcon size={22}/> 
                <span style={styles.navLabel}>Association Management</span>
              </div>
             <div style={styles.navItem(activeTab === 'trips')} onClick={() => goToTab('trips')}>
            <MapPin size={22}/>
            <span style={styles.navLabel}>Trip Management</span>
          </div>
            </>
          )}
          

          <div style={styles.navItem(activeTab === 'tracking')} onClick={() => goToTab('tracking')}>
            <Map size={22}/>
            <span style={styles.navLabel}>Live Tracking</span>
          </div>

          {canAccessFleetManagement && (
            <div style={styles.navItem(activeTab === 'reports')} onClick={() => goToTab('reports')}>
              <BarChart2 size={22}/>
              <span style={styles.navLabel}>Reports</span>
            </div>
          )}
        </div>
            
        <div style={styles.sidebarFooter}>
          <div style={styles.footerInfoLinks}>
            {footerInfoItems.map(({ key, label, icon: Icon }) => (
              <div
                key={key}
                title={label}
                style={styles.footerInfoItem(activeTab === key)}
                onClick={() => goToTab(key)}
              >
                <Icon size={18} />
              </div>
            ))}
          </div>
          <div
            style={{ ...styles.profileSection, cursor: 'pointer', position: 'relative' }}
            onClick={() => setShowProfile(!showProfile)}
          >
            <div style={styles.avatar}>
              {userData?.username ? userData.username[0].toUpperCase() : 'U'}
            </div>
            <div style={styles.profileText}>
              <span style={{ fontSize: '14px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#fff' }}>
                {userData?.username?.split('@')[0]}
              </span>
              <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.6)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {userRole}
              </span>
            </div>
            <button
              type="button"
              title="Logout"
              aria-label="Logout"
              style={styles.profileLogoutButton}
              onClick={(e) => {
                e.stopPropagation();
                handleLogout();
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.18)';
                e.currentTarget.style.color = '#fecaca';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.04)';
                e.currentTarget.style.color = 'rgba(255,255,255,0.72)';
              }}
            >
              <LogOut size={18} />
            </button>
          </div>

{/* Profile Popup Modal */}
{showProfile && (
  <div style={{
    position: 'fixed',
    bottom: '100px',
    left: isCompactShell ? '16px' : (isSidebarOpen ? '220px' : '90px'),
    right: isCompactShell ? '16px' : 'auto',
    backgroundColor: '#fff',
    borderRadius: '16px',
    boxShadow: '0 10px 40px rgba(0,0,0,0.2)',
    padding: '24px',
    zIndex: 999,
    minWidth: isCompactShell ? 0 : '280px',
    maxWidth: isCompactShell ? 'calc(100vw - 32px)' : '360px',
    color: '#1F3A5F'
  }}>
    {/* Close Button */}
    <button 
      onClick={() => setShowProfile(false)}
      style={{
        position: 'absolute', top: '12px', right: '12px',
        background: 'none', border: 'none', cursor: 'pointer',
        fontSize: '18px', color: '#999'
      }}
    >✕</button>

    {/* Avatar */}
    <div style={{display:'flex', flexDirection:'column', alignItems:'center', marginBottom:'20px'}}>
      <div style={{
        width: '70px', height: '70px', borderRadius: '50%',
        backgroundColor: '#1F3A5F', color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '32px', fontWeight: 'bold', marginBottom: '10px'
      }}>
        {userData?.username ? userData.username[0].toUpperCase() : 'U'}
      </div>
      <span style={{fontWeight: '700', fontSize: '18px'}}>
        {userData?.username?.split('@')[0]}
      </span>
      <span style={{
        fontSize: '12px', backgroundColor: '#e8f0fe', color: '#1F3A5F',
        padding: '3px 12px', borderRadius: '20px', marginTop: '6px', fontWeight: '600'
      }}>
        {userRole?.toUpperCase()}
      </span>
    </div>

    {/* Details */}
    <div style={{borderTop: '1px solid #eee', paddingTop: '16px'}}>

  <div style={{marginBottom: '12px'}}>
    <span style={{fontSize: '11px', color: '#999', textTransform: 'uppercase'}}>Email</span>
    <p style={{margin: '4px 0', fontWeight: '600', fontSize: '14px', wordBreak: 'break-all'}}>
{userData?.email ? userData.email : 'N/A'}
    </p>
  </div>

  <div style={{marginBottom: '12px'}}>
    <span style={{fontSize: '11px', color: '#999', textTransform: 'uppercase'}}>Phone Number</span>
    <p style={{margin: '4px 0', fontWeight: '600', fontSize: '14px', wordBreak: 'break-all'}}>
      {userData?.phone || userData?.phone_number || userData?.phoneNumber || userData?.mobile || 'N/A'}
    </p>
  </div>

  {userData?.customerId && (
    <div style={{marginBottom: '12px'}}>
      <span style={{fontSize: '11px', color: '#999', textTransform: 'uppercase'}}>Customer ID</span>
      <p style={{margin: '4px 0', fontWeight: '600', fontSize: '14px', wordBreak: 'break-all'}}>
        {userData.customerId}
      </p>
    </div>
  )}
</div>
  </div>
)}
        </div>
        
      </div>

      <div style={styles.mainContent}>
        <Routes>
          <Route path="/" element={<Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/dashboard" element={<FleetDashboard userRole={userRole} userData={userData} />} />
          <Route path="/superadmin-analytics" element={isSuperAdmin ? <SuperAdminAnalytics userData={userData} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/users" element={canAccessAdminManagement ? <UserManagement userData={userData} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/devices" element={canAccessAdminManagement ? <DeviceManagement userData={userData} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/settings" element={canAccessSettings ? <DeviceSettings userData={userData} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/vehicles" element={canAccessFleetManagement ? <VehicleManagement userData={userData} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/drivers" element={canAccessFleetManagement ? <DriverManagement userData={userData} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/associations" element={canAccessFleetManagement ? <AssociationManagement userData={userData} userRole={userRole} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/trips" element={canAccessFleetManagement ? <TripManagement userData={userData} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/reports" element={canAccessFleetManagement ? <ReportManagement userData={userData} /> : <Navigate to={TAB_PATHS.dashboard} replace />} />
          <Route path="/tracking" element={<TripLiveTracking userData={userData} />} />
          <Route path="/about-us" element={<AboutUs />} />
          <Route path="/contact-us" element={<ContactUs />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="*" element={<Navigate to={TAB_PATHS.dashboard} replace />} />
        </Routes>
      </div>
    </div>
  );
}
