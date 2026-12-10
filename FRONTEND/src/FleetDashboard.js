import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Users, Car, AlertTriangle, Clock, Bell,
  RefreshCw, Route, Shield, Maximize2, Zap, Trash2
} from 'lucide-react';
import useViewport from './useViewport';

const BASE = process.env.REACT_APP_API_BASE_URL;

const toText = (value, fallback = '') => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch (error) {
    return fallback;
  }
};

const toLowerText = (value) => toText(value).toLowerCase();
const normalizeStatus = (value, fallback = 'unknown') => toText(value, fallback).trim().toLowerCase();

const toTimestamp = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
};
 
const normalizeNotification = (alert, index) => ({
  source: normalizeStatus(alert?.source, 'thingsboard'),
  id: toText(alert?.id, `notification-${index}`),
  type: toText(alert?.type, 'Unknown'),
  severity: toText(alert?.severity, 'INFO'),
  status: normalizeStatus(alert?.status),
  vehicle: toText(alert?.vehicle, 'N/A'),
  description: toText(alert?.description),
  startTime: toTimestamp(alert?.startTime),
  endTime: toTimestamp(alert?.endTime),
});

const normalizeAlarm = (alarm, index) => ({
  id: toText(alarm?.id, `alarm-${index}`),
  type: toText(alarm?.type, 'Unknown'),
  severity: toText(alarm?.severity, 'INFO'),
  status: normalizeStatus(alarm?.status),
  vehicle: toText(alarm?.vehicle, 'N/A'),
  startTime: toText(alarm?.startTime, 'N/A'),
});

const normalizeFleetRow = (row) => ({
  ...row,
  tripStatus: normalizeStatus(row?.tripStatus || row?.trip_status, 'unknown'),
});

const MOVING_STATUSES = new Set(['moving']);
const IDLE_STATUSES = new Set(['idle']);
const getTripStatusLabel = (status) => normalizeStatus(status, 'unknown');

const parseJsonSafely = async (response, fallback) => {
  if (!response?.ok) return fallback;
  try {
    return await response.json();
  } catch (error) {
    return fallback;
  }
};

const fetchJsonSafely = async (url, options, fallback) => {
  try {
    const response = await fetch(url, options);
    return await parseJsonSafely(response, fallback);
  } catch (error) {
    console.error('Dashboard request failed:', url, error);
    return fallback;
  }
};

const getAlertStatusLabel = (status) => {
  const normalizedStatus = normalizeStatus(status);
  switch (normalizedStatus) {
    case 'active_unack': return 'Active Unacknowledged';
    case 'active_ack': return 'Active Acknowledged';
    case 'cleared_unack': return 'Cleared Unacknowledged';
    case 'cleared_ack': return 'Cleared Acknowledged';
    case 'resolved': return 'Resolved';
    case 'active': return 'Active';
    default: return normalizedStatus;
  }
};

// ─── BellDropdownPanel ────────────────────────────────────────────────────────
function BellDropdownPanel({ alertHistory, unreadCount, loading, clearing, onRefresh, onClear, onOpenFullscreen }) {
  const { isMobile } = useViewport();
  const [filter, setFilter] = useState('all');

  const filtered = filter === 'active'
    ? alertHistory.filter(a => normalizeStatus(a.status).startsWith('active'))
    : alertHistory;

  const getAlertStyle = (alert) => {
    const severity = normalizeStatus(alert.severity);
    if (alert.source === 'internal' || alert.type === 'ROUTE_DEVIATION') {
      return { bg: '#fef3c7', border: '#f59e0b', icon: <Route size={13}/>, color: '#92400e', label: 'Route Deviation' };
    }
    if (severity === 'critical') {
      return { bg: '#fee2e2', border: '#ef4444', icon: <AlertTriangle size={13}/>, color: '#991b1b', label: alert.type || 'Critical Alarm' };
    }
    if (severity === 'major') {
      return { bg: '#fff7ed', border: '#f97316', icon: <AlertTriangle size={13}/>, color: '#c2410c', label: alert.type || 'Major Alarm' };
    }
    if (severity === 'minor') {
      return { bg: '#fefce8', border: '#eab308', icon: <Zap size={13}/>, color: '#854d0e', label: alert.type || 'Minor Alarm' };
    }
    return { bg: '#eff6ff', border: '#3b82f6', icon: <Shield size={13}/>, color: '#1e40af', label: alert.type || 'TB Alarm' };
  };

  const formatTime = (ts) => {
    const timestamp = toTimestamp(ts);
    return timestamp
      ? new Date(timestamp).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
      : 'N/A';
  };

  const resolved = (status) => ['resolved', 'cleared_unack', 'active_ack'].includes(normalizeStatus(status));

  return (
    <div style={{
      backgroundColor: '#fff', borderRadius: '16px', overflow: 'hidden',
      border: '1px solid #e2e8f0', width: isMobile ? 'calc(100vw - 32px)' : '380px',
      height: isMobile ? '70vh' : '500px',
      boxShadow: '0 20px 40px rgba(0,0,0,0.18)',
      display: 'flex', flexDirection: 'column', maxHeight: '500px',
    }}>
      <div style={{
        padding: '14px 18px',
        background: 'linear-gradient(135deg, #1F3A5F 0%, #2d5282 100%)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: '8px', padding: '6px', display: 'flex' }}>
            <Bell size={16} color="#fff"/>
          </div>
          <div>
            <div style={{ color: '#fff', fontWeight: '800', fontSize: '14px' }}>Live Notifications</div>
            <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: '11px' }}>Current trip alerts</div>
          </div>
          {unreadCount > 0 && (
            <span style={{ backgroundColor: '#ef4444', color: '#fff', borderRadius: '20px', padding: '2px 8px', fontSize: '10px', fontWeight: '800' }}>
              {unreadCount} ACTIVE
            </span>
          )}
        </div>
        <button onClick={onOpenFullscreen} title="Open fullscreen" style={{
          backgroundColor: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.25)',
          borderRadius: '7px', padding: '5px 9px', cursor: 'pointer', color: '#fff',
          display: 'flex', alignItems: 'center',
        }}>
          <Maximize2 size={14}/>
        </button>
      </div>

      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '8px 14px', borderBottom: '1px solid #e2e8f0', flexShrink: 0, backgroundColor: '#fafbfc',
      }}>
        <div style={{ display: 'flex', gap: '4px' }}>
          {[{ key: 'active', label: 'Active' }, { key: 'all', label: 'All' }].map(t => (
            <button key={t.key} onClick={() => setFilter(t.key)} style={{
              padding: '5px 12px', borderRadius: '7px', border: 'none', cursor: 'pointer',
              fontSize: '11px', fontWeight: '700',
              backgroundColor: filter === t.key ? '#1F3A5F' : 'transparent',
              color: filter === t.key ? '#fff' : '#64748b', transition: 'all 0.15s',
            }}>{t.label}</button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={onClear}
            disabled={clearing || alertHistory.length === 0}
            title="Clear notifications"
            style={{
              backgroundColor: alertHistory.length === 0 ? '#f8fafc' : '#fff1f2',
              border: '1px solid #fecdd3',
              color: alertHistory.length === 0 ? '#cbd5e1' : '#e11d48',
              borderRadius: '7px',
              padding: '5px 8px',
              cursor: clearing || alertHistory.length === 0 ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              opacity: clearing ? 0.65 : 1,
            }}
          >
            <Trash2 size={12}/>
          </button>
          <button type="button" onClick={onRefresh} title="Refresh notifications" style={{
            backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', color: '#64748b',
            borderRadius: '7px', padding: '5px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center',
          }}>
            <RefreshCw size={12} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }}/>
          </button>
        </div>
      </div>

      <div style={{ overflowY: 'auto', flex: 1, scrollbarWidth: 'thin' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
            <Shield size={28} style={{ opacity: 0.3, display: 'block', margin: '0 auto 10px' }}/>
            <div style={{ fontWeight: '700', fontSize: '13px' }}>No alerts</div>
          </div>
        ) : filtered.map((alert, i) => {
          const s = getAlertStyle(alert);
          const isRes = resolved(alert.status);
          return (
            <div key={i} style={{
              display: 'flex', alignItems: 'end', gap: '8px',
              padding: '10px 14px', borderBottom: '1px solid #f8fafc',
            }}>
              <div style={{
                flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                backgroundColor: s.bg, border: `1px solid ${s.border}`,
                color: s.color, padding: '5px 6px', borderRadius: '6px', marginTop: '1px',
              }}>{s.icon}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                  <span style={{ fontWeight: '700', fontSize: '12px', color: '#1F3A5F' }}>{alert.vehicle || '—'}</span>
                  <span style={{
                    fontSize: '10px', fontWeight: '700', color: s.color,
                    backgroundColor: s.bg, border: `1px solid ${s.border}`,
                    padding: '1px 6px', borderRadius: '4px', whiteSpace: 'nowrap',
                  }}>{s.label}</span>
                </div>
                {alert.description && (
                  <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {alert.description}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '10px', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <Clock size={10}/> {formatTime(alert.startTime)}
                  </span>
                  <span style={{
                    padding: '1px 7px', borderRadius: '10px', fontSize: '9px', fontWeight: '800',
                    backgroundColor: isRes ? '#f0fdf4' : '#fef2f2',
                    color: isRes ? '#15803d' : '#dc2626',
                  }}>{getAlertStatusLabel(alert.status)}</span>
                  <span style={{
                    fontSize: '9px', fontWeight: '700',
                    backgroundColor: alert.source === 'internal' ? '#ede9fe' : '#e0f2fe',
                    color: alert.source === 'internal' ? '#6d28d9' : '#0369a1',
                    padding: '1px 6px', borderRadius: '4px',
                  }}>
                    {alert.source === 'internal' ? '📍 Deviation' : '🔔 TB'}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ padding: '10px 14px', borderTop: '1px solid #f1f5f9', textAlign: 'center', backgroundColor: '#fafbfc', flexShrink: 0 }}>
        <button onClick={onOpenFullscreen} style={{
          backgroundColor: 'transparent', border: 'none', cursor: 'pointer',
          color: '#3b82f6', fontWeight: '700', fontSize: '12px',
          display: 'inline-flex', alignItems: 'center', gap: '5px',
        }}>
          View all in Notification Center
        </button>
      </div>
    </div>
  );
}

// ─── Main FleetDashboard ──────────────────────────────────────────────────────
export default function FleetDashboard({ userRole, userData }) {
  const { isMobile, isTablet } = useViewport();
  const normalizedRole = (userRole || '').toLowerCase();
  const portalTitle = normalizedRole === 'user' || normalizedRole === 'client' ? 'User Portal' : 'Admin Portal';

  const [criticalCount, setCriticalCount]   = useState(0);
  const [onlineVehicles, setOnlineVehicles] = useState(0);
  const [idleVehicles, setIdleVehicles]     = useState(0);
  const [totalFleet, setTotalFleet]         = useState(0);
  const [fleetOverview, setFleetOverview]   = useState([]);
  const [activeAlarms, setActiveAlarms]     = useState([]);
  const [loading, setLoading]               = useState(false);
  const [alertHistory, setAlertHistory]     = useState([]);
  const [showBell, setShowBell]             = useState(false);
  const [showNotificationCenter, setShowNotificationCenter] = useState(false);
  const [unreadCount, setUnreadCount]       = useState(0);
  const [clearingNotifications, setClearingNotifications] = useState(false);
  const [searchTerm, setSearchTerm]         = useState('');

  const selectedStatuses = ['active_unack', 'active_ack', 'cleared_unack', 'cleared_ack'];
  const bellRef = useRef(null);

  const getOpts = () => {
    const token = localStorage.getItem('token');
    return {
      headers: {
        'x-client-id': String(userData?.client_id || userData?.id || ''),
        'x-role': normalizedRole,
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
    };
  };

const fetchAllData = async () => {
    try {
      setLoading(true);
      const opts = getOpts();
      const [dataAlarms, dataAlarmsCount, dataTable, dataNotifs] = await Promise.all([
        fetchJsonSafely(`${BASE}/api/dashboard/alarms`, opts, { totalAlarms: 0, alarms: [] }),
        fetchJsonSafely(`${BASE}/api/dashboard/alarms/count`, opts, { totalAlarms: 0, alarms: [] }),
        fetchJsonSafely(`${BASE}/api/dashboard/vehicles-overview`, opts, []),
        fetchJsonSafely(`${BASE}/api/dashboard/notifications?pageSize=1000`, opts, { notifications: [] }),
      ]);

      const normalizedAlarms = Array.isArray(dataAlarms.alarms) ? dataAlarms.alarms.map(normalizeAlarm) : [];
      setActiveAlarms(normalizedAlarms); // Recent Alerts table — last 60 min, any status

      const mergedCritical = Array.isArray(dataAlarmsCount.alarms) ? dataAlarmsCount.alarms : [];
      setCriticalCount(mergedCritical.length); // Critical Alerts card — TB + route deviation, no time window

      const validData = Array.isArray(dataTable) ? dataTable.map(normalizeFleetRow) : [];
      setIdleVehicles(validData.filter((row) => row.driverName !== null && IDLE_STATUSES.has(row.tripStatus)).length);
      setOnlineVehicles(validData.filter((row) => row.driverName !== null && MOVING_STATUSES.has(row.tripStatus)).length);
      setFleetOverview(validData);
      setTotalFleet(validData.length);
      const notifications = Array.isArray(dataNotifs.notifications) ? dataNotifs.notifications.map(normalizeNotification) : [];
      setAlertHistory(notifications);
      setUnreadCount(notifications.filter(n => n.status === 'active_unack').length);
      setLoading(false);
    } catch (error) {
      console.error('Fetch Error:', error);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
    const interval = setInterval(fetchAllData, 15000);
    return () => clearInterval(interval);
  }, [userData, normalizedRole]);

  const handleClearNotifications = async () => {
    if (clearingNotifications || alertHistory.length === 0) return;

    const notificationIds = alertHistory.map((alert) => alert.id).filter(Boolean);
    try {
      setClearingNotifications(true);
      const opts = getOpts();
      const response = await fetch(`${BASE}/api/dashboard/notifications/clear`, {
        method: 'POST',
        headers: {
          ...opts.headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ notificationIds }),
      });

      if (!response.ok) {
        throw new Error('Failed to clear notifications');
      }

      setAlertHistory([]);
      setActiveAlarms([]);
      setUnreadCount(0);
      setCriticalCount(0);
      await fetchAllData();
    } catch (error) {
      console.error('Clear notifications failed:', error);
      await fetchAllData();
    } finally {
      setClearingNotifications(false);
    }
  };

  const handleBellToggle = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setShowBell(prev => !prev);
  }, []);

  useEffect(() => {
    const closeBellOnOutsidePointerDown = (e) => {
      if (!bellRef.current || bellRef.current.contains(e.target)) return;
      setShowBell(false);
    };

    document.addEventListener('pointerdown', closeBellOnOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', closeBellOnOutsidePointerDown);
  }, []);

  const filteredNotifications = alertHistory.filter(alert => {
    const search = searchTerm.toLowerCase();
    const formattedDateTime = alert.startTime ? new Date(alert.startTime).toLocaleString('en-IN').toLowerCase() : '';
    const formattedDate = alert.startTime ? new Date(alert.startTime).toLocaleDateString('en-IN').toLowerCase() : '';
    const formattedTime = alert.startTime ? new Date(alert.startTime).toLocaleTimeString('en-IN').toLowerCase() : '';
    const matchesSearch =
      toLowerText(alert.vehicle).includes(search) ||
      toLowerText(alert.type).includes(search) ||
      toLowerText(alert.severity).includes(search) ||
      getAlertStatusLabel(alert.status).toLowerCase().includes(search) ||
      formattedDateTime.includes(search) ||
      formattedDate.includes(search) ||
      formattedTime.includes(search);
    const matchesStatus = selectedStatuses.length === 0 || selectedStatuses.includes(normalizeStatus(alert.status));
    return matchesSearch && matchesStatus;
  });

  const styles = {
    main: {
      flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: 'transparent',
      padding: isMobile ? '18px' : isTablet ? '24px' : '30px 40px',
      height: '100%', minHeight: 0, overflowY: 'auto', overflowX: 'hidden',
      background:'#f8fafc',
    },
    grid4: {
      display: 'grid',
      gridTemplateColumns: isMobile ? '1fr' : isTablet ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, 1fr)',
      gap: isMobile ? '14px' : '20px',
      marginBottom: '30px',
    },
    card: {
      background: 'linear-gradient(135deg, #e6f0fa 0%, #f8fbff 100%)',
      padding: isMobile ? '20px' : '30px',
      borderRadius: isMobile ? '18px' : '30px',
      position: 'relative',
      overflow: 'hidden',
      boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
      border: '4px solid #f1f5f9',
    },
    iconBox: {
      width: '40px', height: '40px', borderRadius: '8px',
      display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '15px',
    },
    // Option 3: colored left border per table, set individually below
    tableWrapper: {
      backgroundColor: '#fff',
      borderRadius: '16px',
      border:  '1px solid rgba(255,255,255,0.4)',
      background: 'rgba(255, 255, 255, 0.6)',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      overflow: 'hidden',
      marginBottom: '30px',
      display: 'flex',
      flexDirection: 'column',
      boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
    },
    // Option 1: dark navy header
    th: {
      textAlign: 'left',
      padding: '13px 20px',
      backgroundColor: '#1F3A5F',
      color: '#e2e8f0',
      fontWeight: '700',
      textTransform: 'uppercase',
      fontSize: '12px',
      letterSpacing: '0.08em',
    },
    td: {
      padding: '14px 20px',
      borderBottom: '1px solid #e2e8f0',
      color: '#1e293b',
      fontSize: '13px',
    },
    badgeActive: { backgroundColor: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: 'bold' },
    badgeAlert:  { backgroundColor: '#fee2e2', color: '#991b1b', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: 'bold' },
    badgeMajor:  { color: '#f97316', fontWeight: 'bold' },
  };

  const cardWithAccent = (color) => ({
    ...styles.card,
    border: 'none',
    borderTop: `4px solid ${color}`,
  });

  return (
    <div style={styles.main}>
      {/* HEADER */}
      <div style={{ marginBottom: '30px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ marginBottom: '30px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '24px', fontWeight: '800', color: '#1F3A5F', letterSpacing: '-0.5px' }}>
              {portalTitle}
            </div>
            <div style={{ marginTop: '6px', fontSize: '14px', color: '#64748b', fontWeight: '700' }}>
              Real-time overview of your fleet operations and safety metrics.
            </div>
          </div>
        </div>

        {/* BELL */}
        <div ref={bellRef} onPointerDown={(e) => e.stopPropagation()} style={{ position: 'relative', zIndex: 1200 }}>
          <button type="button" onClick={handleBellToggle} aria-label="Open notifications" aria-expanded={showBell} style={{
            position: 'relative', cursor: 'pointer', width: '46px', height: '42px', padding: 0,
            backgroundColor: '#fff', borderRadius: '10px',
            border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0,
          }}>
            <Bell size={20} color={showBell ? '#3b82f6' : '#1F3A5F'}/>
            {unreadCount > 0 && (
              <span style={{
                position: 'absolute', top: '-5px', right: '-5px',
                backgroundColor: '#ef4444', color: '#fff', fontSize: '10px', fontWeight: '800',
                padding: '2px 6px', borderRadius: '10px', border: '2px solid #f8fafc', lineHeight: '1.2',
                pointerEvents: 'none',
              }}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
          {showBell && (
            <div style={{ position: 'absolute', top: 'calc(100% + 10px)', right: isMobile ? '-8px' : 0, zIndex: 1300 }}>
              <BellDropdownPanel
                alertHistory={alertHistory}
                unreadCount={unreadCount}
                loading={loading}
                clearing={clearingNotifications}
                onRefresh={fetchAllData}
                onClear={handleClearNotifications}
                onOpenFullscreen={() => { setShowBell(false); setShowNotificationCenter(true); }}
              />
            </div>
          )}
        </div>
      </div>

      <div style={{ flex: 1 }}>
        {/* STAT CARDS */}
        <div style={styles.grid4}>
          <div style={cardWithAccent('#6366f1')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ fontSize: '20px', color: '#64748b', fontWeight: 700 }}>Vehicles Online</div>
              <div style={{ ...styles.iconBox, backgroundColor: '#eef2ff' }}><Car size={30} color="#6366f1"/></div>
            </div>
            <div style={{ fontSize: '28px', fontWeight: 'bold' }}>{onlineVehicles}</div>
          </div>

          <div style={cardWithAccent('#06b6d4')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ fontSize: '20px', color: '#64748b', fontWeight: 700 }}>Idle</div>
              <div style={{ ...styles.iconBox, backgroundColor: '#ecfeff' }}><Clock size={30} color="#06b6d4"/></div>
            </div>
            <div style={{ fontSize: '28px', fontWeight: 'bold' }}>{idleVehicles}</div>
          </div>

          <div style={cardWithAccent('#3b82f6')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ fontSize: '20px', color: '#64748b', fontWeight: 700 }}>Total Fleet</div>
              <div style={{ ...styles.iconBox, backgroundColor: '#eff6ff' }}><Users size={30} color="#3b82f6"/></div>
            </div>
            <div style={{ fontSize: '28px', fontWeight: 'bold' }}>{totalFleet}</div>
          </div>

          <div style={cardWithAccent('#ef4444')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ fontSize: '20px', color: '#64748b', fontWeight: 700 }}>Critical Alerts</div>
              <div style={{ ...styles.iconBox, backgroundColor: '#fef2f2' }}><AlertTriangle size={30} color="#ef4444"/></div>
            </div>
            <div style={{ fontSize: '28px', fontWeight: 'bold' }}>{criticalCount}</div>
          </div>
        </div>

        {/* FLEET TABLE */}
        <div style={styles.tableWrapper}>
          <div style={{
            padding: '15px 20px', fontWeight: '800', color: '#1F3A5F',
            borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '8px',
          }}>
            <Car size={18}/> Live Fleet Status
          </div>
          <div style={{
            overflowX: 'auto', overflowY: 'auto',
            maxHeight: isMobile ? '300px' : '360px',
            minHeight: isMobile ? '220px' : '280px',
          }}>
            <table style={{
              width: '100%', minWidth: isMobile ? '620px' : '100%',
              borderCollapse: 'collapse', fontSize: '13px',
            }}>
              <thead>
                <tr>
                  <th style={styles.th}>Vehicle</th>
                  <th style={styles.th}>Status</th>
                  <th style={styles.th}>Driver</th>
                  <th style={{ ...styles.th,}}>Speed</th>
                </tr>
              </thead>
              <tbody>
                {fleetOverview.map((row, i) => (
                  <tr
                    key={i}
                    style={{ backgroundColor: '#ffffff', transition: 'background 0.15s' }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = '#f8faff';
                      e.currentTarget.style.borderLeft = '3px solid #6366f1';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = '#ffffff';
                      e.currentTarget.style.borderLeft = '3px solid transparent';
                    }}
                  >
                    <td style={{ ...styles.td, borderLeft: '3px solid transparent' }}>{row.vehicleId}</td>
                    <td style={styles.td}>
                      <span style={MOVING_STATUSES.has(row.tripStatus) ? styles.badgeActive : styles.badgeAlert}>
                        {getTripStatusLabel(row.tripStatus)}
                      </span>
                    </td>
                    <td style={styles.td}>{row.driverName || 'N/A'}</td>
                    <td style={{ ...styles.td, fontVariant: 'tabular-nums' }}>
                      {row.speed || 0} kmph
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* ALARMS TABLE */}
        <div style={styles.tableWrapper}>
          <div style={{
            padding: '15px 20px', fontWeight: '800', color: '#1F3A5F',
            borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '8px',
          }}>
            <Bell size={18} color="#ef4444"/> Recent Alerts
          </div>
          <div style={{
            overflowX: 'auto', overflowY: 'auto',
            maxHeight: isMobile ? '300px' : '360px',
            minHeight: isMobile ? '220px' : '280px',
          }}>
            <table style={{
              width: '100%', minWidth: isMobile ? '620px' : '100%',
              borderCollapse: 'collapse', fontSize: '13px',
            }}>
              <thead>
                <tr>
                  <th style={styles.th}>Time</th>
                  <th style={styles.th}>Originator</th>
                  <th style={styles.th}>Type</th>
                  <th style={styles.th}>Severity</th>
                  <th style={styles.th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {activeAlarms.length === 0 ? (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', padding: '40px 20px', color: '#94a3b8', fontSize: '13px' }}>
                      <div style={{ marginBottom: '8px', fontSize: '22px', opacity: 0.3 }}>🔔</div>
                      No active alerts found.
                    </td>
                  </tr>
                ) : activeAlarms.map((alarm, i) => (
                  <tr
                    key={i}
                    style={{ backgroundColor: '#ffffff', transition: 'background 0.15s' }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = '#fff8f8';
                      e.currentTarget.style.borderLeft = '3px solid #ef4444';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = '#ffffff';
                      e.currentTarget.style.borderLeft = '3px solid transparent';
                    }}
                  >
                    <td style={{ ...styles.td, borderLeft: '3px solid transparent' }}>{alarm.startTime}</td>
                    <td style={styles.td}><strong>{alarm.vehicle}</strong></td>
                    <td style={styles.td}>{alarm.type}</td>
                    <td style={styles.td}>
                      <span style={alarm.severity === 'MAJOR' || alarm.severity === 'CRITICAL' ? styles.badgeMajor : {}}>
                        {alarm.severity}
                      </span>
                    </td>
                    <td style={styles.td}>{getAlertStatusLabel(alarm.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* NOTIFICATION CENTER MODAL */}
      {showNotificationCenter && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 9999,
          display: 'flex', justifyContent: 'center', alignItems: 'center',
        }}>
          <div style={{
            width: '96%', height: '94%', backgroundColor: '#fff',
            borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column',
          }}>
            <div style={{
              padding: '18px 24px', background: '#1F3A5F', color: '#fff',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div>
                <div style={{ fontSize: '20px', fontWeight: '800' }}>Notification Center</div>
                <div style={{ fontSize: '12px', opacity: 0.7 }}>Current trip alerts and deviations</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={handleClearNotifications}
                  disabled={clearingNotifications || alertHistory.length === 0}
                  style={{
                    background: alertHistory.length === 0 ? 'rgba(255,255,255,0.45)' : '#fff1f2',
                    color: alertHistory.length === 0 ? 'rgba(255,255,255,0.7)' : '#be123c',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    cursor: clearingNotifications || alertHistory.length === 0 ? 'not-allowed' : 'pointer',
                    fontWeight: '800',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    opacity: clearingNotifications ? 0.7 : 1,
                  }}
                >
                  <Trash2 size={14}/>
                  {clearingNotifications ? 'Clearing...' : 'Clear'}
                </button>
                <button onClick={() => setShowNotificationCenter(false)} style={{
                  background: '#fff', border: 'none', borderRadius: '8px',
                  padding: '8px 14px', cursor: 'pointer', fontWeight: '700',
                }}>
                  Close
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
              <div style={{
                background: '#ffffff', border: '1px solid #dbe3ee', borderRadius: '14px',
                padding: '20px', marginBottom: '20px', boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
              }}>
                <div style={{ display: 'flex', gap: isMobile ? '16px' : '70px', flexWrap: 'wrap', alignItems: 'end', marginBottom: '18px' }}>
                  <div style={{ flex: 1, minWidth: isMobile ? '100%' : '520px' }}>
                    <div style={{ fontSize: '13px', fontWeight: '700', marginBottom: '10px', color: '#475569', letterSpacing: '0.2px' }}>
                      Search
                    </div>
                    <input
                      type="text"
                      placeholder="Search by vehicle, type, or description..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      style={{
                        width: '100%', height: '44px', padding: '0 14px',
                        border: '1px solid #cbd5e1', borderRadius: '10px',
                        outline: 'none', fontSize: '14px', background: '#fff',
                      }}
                    />
                  </div>
                </div>
              </div>

              <div style={{
                borderRadius: '12px', overflow: 'hidden',
                border: '1px solid #e2e8f0', borderLeft: '4px solid #6366f1',
                boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
              }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', backgroundColor: '#fff' }}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Vehicle</th>
                      <th style={styles.th}>Type</th>
                      <th style={styles.th}>Severity</th>
                      <th style={styles.th}>Status</th>
                      <th style={styles.th}>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredNotifications.length === 0 ? (
                      <tr>
                        <td colSpan="5" style={{ textAlign: 'center', padding: '40px 20px', color: '#94a3b8', fontWeight: '700' }}>
                          No notifications found.
                        </td>
                      </tr>
                    ) : filteredNotifications.map((alert, i) => (
                      <tr
                        key={i}
                        style={{ backgroundColor: '#ffffff', transition: 'background 0.15s' }}
                        onMouseEnter={e => {
                          e.currentTarget.style.backgroundColor = '#f8faff';
                          e.currentTarget.style.borderLeft = '3px solid #6366f1';
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.backgroundColor = '#ffffff';
                          e.currentTarget.style.borderLeft = '3px solid transparent';
                        }}
                      >
                        <td style={{ ...styles.td, borderLeft: '3px solid transparent' }}>{alert.vehicle || 'N/A'}</td>
                        <td style={styles.td}>{alert.type}</td>
                        <td style={styles.td}>{alert.severity}</td>
                        <td style={styles.td}>{getAlertStatusLabel(alert.status)}</td>
                        <td style={styles.td}>{alert.startTime ? new Date(alert.startTime).toLocaleString() : 'N/A'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
