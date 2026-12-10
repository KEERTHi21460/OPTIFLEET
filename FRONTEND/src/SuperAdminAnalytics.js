import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  Building2, Users, Smartphone, Truck, User, 
  RefreshCw, Search, ArrowUpRight, TrendingUp 
} from 'lucide-react';

const API_ANALYTICS_URL = `${process.env.REACT_APP_API_BASE_URL}/api/dashboard/superadmin/analytics`;

export default function SuperAdminAnalytics({ userData }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const fetchAnalytics = async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    
    setError(null);
    try {
      const savedUser = localStorage.getItem('userData');
      const parsed = savedUser ? JSON.parse(savedUser) : null;
      const clientId = parsed?.client_id;
      const role = parsed?.role;
      const token = localStorage.getItem('token');

      const res = await axios.get(API_ANALYTICS_URL, {
        headers: {
          'x-client-id': clientId,
          'x-role': role,
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      setData(res.data);
    } catch (err) {
      console.error('Error fetching analytics:', err);
      setError(err.response?.data?.message || 'Failed to fetch analytics dashboard data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const handleRefresh = () => {
    fetchAnalytics(true);
  };

  const filteredOrganizations = data?.organizations?.filter(org => {
    const query = searchQuery.toLowerCase();
    return (
      String(org.orgId).includes(query) ||
      (org.ownerName && org.ownerName.toLowerCase().includes(query)) ||
      (org.ownerUsername && org.ownerUsername.toLowerCase().includes(query))
    );
  }) || [];

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.spinner}></div>
        <p style={styles.loadingText}>Analyzing Enterprise Fleet Systems...</p>
      </div>
    );
  }

  const summary = data?.summary || {
    totalOrganizations: 0,
    totalUsers: 0,
    totalDevices: 0,
    totalVehicles: 0,
    totalDrivers: 0
  };

  return (
    <div style={styles.container}>
      <style>{`
        tr:hover td { background-color: #f0f4ff !important; transition: 0.2s; }
      `}</style>
      {/* HEADER */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>System Analytics</h1>
          <p style={styles.subtitle}>Global status overview and tenant resource allocation map</p>
        </div>
        <button 
          onClick={handleRefresh} 
          disabled={refreshing}
          style={styles.refreshButton}
        >
          <RefreshCw size={18} style={refreshing ? styles.spinAnimation : {}} />
          {refreshing ? 'Refreshing...' : 'Refresh Data'}
        </button>
      </div>

      {error && (
        <div style={styles.errorBox}>
          <p style={{ margin: 0 }}>⚠️ {error}</p>
        </div>
      )}

      {/* KPI GRID */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <div style={{ ...styles.kpiIconWrapper, backgroundColor: 'rgba(99, 102, 241, 0.15)', color: '#6366f1' }}>
              <Building2 size={24} />
            </div>
            <span style={styles.kpiLabel}>Organizations</span>
          </div>
          <div style={styles.kpiValue}>{summary.totalOrganizations}</div>
          <div style={styles.kpiFooter}>
            <TrendingUp size={14} color="#10b981" style={{ marginRight: '4px' }} />
            <span style={{ color: '#10b981', fontWeight: '600' }}>Active Entities</span>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <div style={{ ...styles.kpiIconWrapper, backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
              <Users size={24} />
            </div>
            <span style={styles.kpiLabel}>Total Users</span>
          </div>
          <div style={styles.kpiValue}>{summary.totalUsers}</div>
          <div style={styles.kpiFooter}>
            <span style={{ color: '#64748b' }}>Standard & Client Roles</span>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <div style={{ ...styles.kpiIconWrapper, backgroundColor: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
              <Smartphone size={24} />
            </div>
            <span style={styles.kpiLabel}>Total Devices</span>
          </div>
          <div style={styles.kpiValue}>{summary.totalDevices}</div>
          <div style={styles.kpiFooter}>
            <span style={{ color: '#64748b' }}>ThingsBoard Associated</span>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <div style={{ ...styles.kpiIconWrapper, backgroundColor: 'rgba(14, 165, 233, 0.15)', color: '#0ea5e9' }}>
              <Truck size={24} />
            </div>
            <span style={styles.kpiLabel}>Vehicles</span>
          </div>
          <div style={styles.kpiValue}>{summary.totalVehicles}</div>
          <div style={styles.kpiFooter}>
            <span style={{ color: '#64748b' }}>Registered Fleet Units</span>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiHeader}>
            <div style={{ ...styles.kpiIconWrapper, backgroundColor: 'rgba(236, 72, 153, 0.15)', color: '#ec4899' }}>
              <User size={24} />
            </div>
            <span style={styles.kpiLabel}>Drivers</span>
          </div>
          <div style={styles.kpiValue}>{summary.totalDrivers}</div>
          <div style={styles.kpiFooter}>
            <span style={{ color: '#64748b' }}>Assigned Operators</span>
          </div>
        </div>
      </div>

      {/* TABLE SECTION */}
      <div style={styles.tableCard}>
        <div style={styles.tableHeader}>
          <h2 style={styles.tableTitle}>Tenant Allocations & Metrics</h2>
          <div style={styles.searchWrapper}>
            <Search size={18} style={styles.searchIcon} />
            <input 
              type="text" 
              placeholder="Search by name, username or org ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={styles.searchInput}
            />
          </div>
        </div>

        <div style={styles.tableResponsive}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Org ID</th>
                <th style={styles.th}>Owner Name</th>
                <th style={styles.th}>Username</th>
                <th style={styles.th}>Created Date</th>
                <th style={{ ...styles.th, textAlign: 'center' }}>Users</th>
                <th style={{ ...styles.th, textAlign: 'center' }}>Devices</th>
                <th style={{ ...styles.th, textAlign: 'center' }}>Vehicles</th>
                <th style={{ ...styles.th, textAlign: 'center' }}>Drivers</th>
                <th style={{ ...styles.th, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrganizations.length > 0 ? (
                filteredOrganizations.map((org) => (
                  <tr key={org.orgId} style={styles.tr}>
                    <td style={{ ...styles.td, color: '#2563eb', fontWeight: 'bold' }}>#{org.orgId}</td>
                    <td style={{ ...styles.td, fontWeight: '600' }}>{org.ownerName}</td>
                    <td style={styles.td}>{org.ownerUsername || 'N/A'}</td>
                    <td style={styles.td}>
                      {org.createdAt ? new Date(org.createdAt).toLocaleDateString(undefined, {
                        year: 'numeric', month: 'short', day: 'numeric'
                      }) : 'N/A'}
                    </td>
                    <td style={{ ...styles.td, textAlign: 'center' }}>
                      <span style={{ ...styles.badge, backgroundColor: 'rgba(99, 102, 241, 0.1)', color: '#6366f1' }}>{org.userCount}</span>
                    </td>
                    <td style={{ ...styles.td, textAlign: 'center' }}>
                      <span style={{ ...styles.badge, backgroundColor: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b' }}>{org.deviceCount}</span>
                    </td>
                    <td style={{ ...styles.td, textAlign: 'center' }}>
                      <span style={{ ...styles.badge, backgroundColor: 'rgba(14, 165, 233, 0.1)', color: '#0ea5e9' }}>{org.vehicleCount}</span>
                    </td>
                    <td style={{ ...styles.td, textAlign: 'center' }}>
                      <span style={{ ...styles.badge, backgroundColor: 'rgba(236, 72, 153, 0.1)', color: '#ec4899' }}>{org.driverCount}</span>
                    </td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>
                      <button 
                        style={styles.actionButton}
                        onClick={() => alert(`Organization detail viewing is scoped to ID #${org.orgId}`)}
                      >
                        Details <ArrowUpRight size={14} style={{ marginLeft: '4px' }} />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="9" style={styles.noDataTd}>
                    No organizations found matching your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const styles = {
  container: {
    padding: '30px',
    backgroundColor: '#f8fafc',
    color: '#1e293b',
    minHeight: '100%',
    overflowY: 'auto',
    fontFamily: '"Inter", sans-serif',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '35px',
    borderBottom: '1px solid #e2e8f0',
    paddingBottom: '20px',
  },
  title: {
    fontSize: '32px',
    fontWeight: '800',
    margin: 0,
    color: '#1F3A5F',
    letterSpacing: '-0.5px',
  },
  subtitle: {
    fontSize: '14px',
    color: '#64748b',
    margin: '6px 0 0 0',
  },
  refreshButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    backgroundColor: '#ffffff',
    color: '#1F3A5F',
    border: '1px solid #cbd5e1',
    borderRadius: '12px',
    padding: '10px 18px',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    outline: 'none',
    boxShadow: '0 1px 2px 0 rgba(0,0,0,0.05)',
  },
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '20px',
    marginBottom: '35px',
  },
  kpiCard: {
    background: '#ffffff',
    borderRadius: '20px',
    padding: '24px',
    border: '1px solid #e2e8f0',
    boxShadow: '0 4px 15px rgba(0, 0, 0, 0.05)',
    transition: 'transform 0.3s ease, border-color 0.3s ease',
  },
  kpiHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    marginBottom: '16px',
  },
  kpiIconWrapper: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '45px',
    height: '45px',
    borderRadius: '14px',
  },
  kpiLabel: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#64748b',
  },
  kpiValue: {
    fontSize: '36px',
    fontWeight: '800',
    color: '#1e293b',
    marginBottom: '8px',
  },
  kpiFooter: {
    display: 'flex',
    alignItems: 'center',
    fontSize: '12px',
  },
  tableCard: {
    background: '#ffffff',
    borderRadius: '24px',
    padding: '28px',
    border: '1px solid #e2e8f0',
    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05)',
    overflow: 'hidden',
  },
  tableHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '20px',
    marginBottom: '24px',
  },
  tableTitle: {
    fontSize: '20px',
    fontWeight: '700',
    margin: 0,
    color: '#1F3A5F',
  },
  searchWrapper: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    width: '320px',
  },
  searchIcon: {
    position: 'absolute',
    left: '14px',
    color: '#94a3b8',
  },
  searchInput: {
    width: '100%',
    backgroundColor: '#f1f5f9',
    border: '1px solid #cbd5e1',
    borderRadius: '14px',
    padding: '12px 16px 12px 42px',
    color: '#1e293b',
    fontSize: '14px',
    outline: 'none',
    transition: 'border-color 0.3s ease',
  },
  tableResponsive: {
    overflowX: 'auto',
    width: '100%',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    textAlign: 'left',
  },
  th: {
    padding: '16px 20px',
    backgroundColor: '#1F3A5F',
    color: '#ffffff',
    fontSize: '13px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  tr: {
    borderBottom: '1px solid #e2e8f0',
    transition: 'background-color 0.2s ease',
  },
  td: {
    padding: '18px 20px',
    color: '#334155',
    fontSize: '14px',
  },
  badge: {
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: '8px',
    fontWeight: '700',
    fontSize: '12px',
  },
  actionButton: {
    display: 'inline-flex',
    alignItems: 'center',
    backgroundColor: 'transparent',
    color: '#1F3A5F',
    border: 'none',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: '600',
    transition: 'color 0.2s ease',
    outline: 'none',
  },
  noDataTd: {
    padding: '40px',
    textAlign: 'center',
    color: '#64748b',
    fontSize: '15px',
  },
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  spinner: {
    width: '50px',
    height: '50px',
    border: '3px solid rgba(31, 58, 95, 0.1)',
    borderTop: '3px solid #1F3A5F',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
    marginBottom: '20px',
  },
  loadingText: {
    color: '#64748b',
    fontSize: '16px',
    fontWeight: '600',
  },
  spinAnimation: {
    animation: 'spin 1.5s linear infinite',
  },
  errorBox: {
    backgroundColor: '#fef2f2',
    color: '#b91c1c',
    border: '1px solid #fca5a5',
    borderRadius: '12px',
    padding: '16px 20px',
    marginBottom: '25px',
    fontSize: '14px',
    fontWeight: '600',
  }
};
