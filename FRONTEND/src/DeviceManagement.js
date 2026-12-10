import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import { Plus, Pencil, Trash2, X, Smartphone, Eye, Search, Upload, Download, RefreshCw } from 'lucide-react';
import AppNotification from './components/AppNotification';

const API_URL = `${process.env.REACT_APP_API_BASE_URL}/api/devices`;
const SILENCE_THRESHOLDS = [1, 3, 7, 30];

const DeviceManagement = ({ userData }) => {
  const [devices, setDevices] = useState([]);
  const [assignableUsers, setAssignableUsers] = useState([]);
  const [globalSearch, setGlobalSearch] = useState('');
  const [modalMode, setModalMode] = useState(null);
  const [formData, setFormData] = useState({});
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 900);
  const [notification, setNotification] = useState(null);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [silenceDays, setSilenceDays] = useState(1);
  const [silenceReport, setSilenceReport] = useState([]);
  const [silenceLoading, setSilenceLoading] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const importInputRef = useRef(null);
  const userRole = String(userData?.role || '').toLowerCase();
  const isAdmin = userRole === 'admin';

  const getHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'x-client-id': String(userData?.client_id || userData?.id || ''),
      'x-role': (userData?.role || 'admin').toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  };

  const showNotification = (message, type = 'error', mode = 'modal') => {
    setNotification({ message, type, mode });
  };

  const fetchDevices = async () => {
    try {
      const res = await axios.get(API_URL, { headers: getHeaders() });
      setDevices(res.data);
    } catch (err) {
      console.error('Fetch error', err);
    }
  };

  const fetchAssignableUsers = async () => {
    try {
      const res = await axios.get(`${API_URL}/assignable-users`, { headers: getHeaders() });
      setAssignableUsers(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Assignable users fetch error', err);
      setAssignableUsers([]);
    }
  };

  const fetchDeviceSilenceReport = async (days = silenceDays) => {
    if (!isAdmin) return;
    setSilenceLoading(true);
    try {
      const res = await axios.get(`${API_URL}/silence-report`, {
        headers: getHeaders(),
        params: { days }
      });
      setSilenceReport(Array.isArray(res.data?.vehicles) ? res.data.vehicles : []);
    } catch (err) {
      setSilenceReport([]);
      showNotification(err.response?.data?.message || 'Failed to load device report', 'error', 'modal');
    } finally {
      setSilenceLoading(false);
    }
  };

  useEffect(() => {
    if (!userData) return;
    fetchDevices();
    fetchAssignableUsers();

    const handleResize = () => setIsMobile(window.innerWidth <= 900);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [userData]);

  useEffect(() => {
    if (!userData || !isAdmin) return;
    fetchDeviceSilenceReport(silenceDays);
  }, [userData, isAdmin, silenceDays]);

  const filteredDevices = useMemo(() => {
    const search = globalSearch.toLowerCase();
    return devices.filter((d) => (
      (d.device_id || '').toLowerCase().includes(search) ||
      (d.device_model || '').toLowerCase().includes(search) ||
      (d.mobile_number || '').toLowerCase().includes(search) ||
      getAssignedUserLabel(d).toLowerCase().includes(search)
    ));
  }, [devices, globalSearch]);

  const openModal = (mode, d = null) => {
    setModalMode(mode);
    if (d) {
      setFormData({
        id: d.id,
        deviceId: d.device_id,
        deviceType: d.device_type,
        mobileNumber: d.mobile_number,
        imeiNumber: d.imei_number,
        deviceModel: d.device_model,
        status: d.status,
        assignedUserId: d.associated_user_id || ''
      });
    } else {
      setFormData({
        deviceId: '',
        deviceType: '',
        mobileNumber: '',
        imeiNumber: '',
        deviceModel: '',
        status: true,
        assignedUserId: ''
      });
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const payload = {
      deviceId: formData.deviceId,
      deviceType: formData.deviceType,
      mobileNumber: formData.mobileNumber,
      imeiNumber: formData.imeiNumber,
      deviceModel: formData.deviceModel,
      status: formData.status,
      assignedUserId: formData.assignedUserId || null
    };

    try {
      if (modalMode === 'add') {
        await axios.post(`${API_URL}/create`, payload, { headers: getHeaders() });
      } else {
        await axios.put(`${API_URL}/${formData.id}`, payload, { headers: getHeaders() });
      }
      fetchDevices();
      setModalMode(null);
      showNotification('Device saved successfully.', 'success', 'toast');
    } catch (err) {
      showNotification(err.response?.data?.message || err.response?.data?.error || 'Error saving device');
    }
  };

  const handleDelete = (id) => {
    setDeleteTargetId(id);
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      await axios.delete(`${API_URL}/${deleteTargetId}`, { headers: getHeaders() });
      fetchDevices();
      setDeleteTargetId(null);
      showNotification('Device deleted successfully.', 'success', 'toast');
    } catch (err) {
      showNotification('Delete failed');
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await axios.post(`${API_URL}/import`, formData, {
        headers: { ...getHeaders(), 'Content-Type': 'multipart/form-data' }
      });
      fetchDevices();
      const imported = res.data?.importedCount || 0;
      const failed = res.data?.errorCount || 0;
      const firstError = res.data?.errors?.[0]?.message;
      if (imported === 0 && failed === 0) {
        showNotification('No device rows were imported. Please check that the file contains device data below the header row.', 'error', 'modal');
        return;
      }
      showNotification(
        `Imported ${imported} device(s).${failed ? ` ${failed} failed${firstError ? `: ${firstError}` : '.'}` : ''}`,
        failed ? 'error' : 'success',
        failed ? 'modal' : 'toast'
      );
    } catch (err) {
      showNotification(err.response?.data?.message || err.response?.data?.error || 'Import failed');
    }
  };

  const renderNoResultsRow = () => (
    <tr>
      <td
        colSpan={7}
        style={{
          padding: '60px',
          textAlign: 'center',
          color: '#94a3b8',
          fontSize: '15px',
          fontWeight: '600'
        }}
      >
        {globalSearch ? 'No devices found for this search.' : 'No devices found.'}
      </td>
    </tr>
  );

  const formatDateTime = (value) => {
    if (!value) return 'Never';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Never';
    return date.toLocaleString();
  };

  const formatDaysSilent = (value) => {
    if (value === null || value === undefined || value === '') return 'Never sent';
    const parsed = Number(value);
    if (Number.isNaN(parsed)) return String(value);
    return `${parsed.toFixed(2)} days`;
  };

  const getReportAssignedLabel = (row) => {
    return row.assigned_to_name?.trim() || (row.client_id ? `Client #${row.client_id}` : 'Not assigned');
  };

  const exportDeviceSilenceReport = () => {
    if (!silenceReport.length) {
      showNotification('No rows to export for the selected threshold.', 'info', 'toast');
      return;
    }

    const escapeCsv = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const headers = ['Vehicle Reg No', 'Owner', 'Assigned To', 'Device ID', 'Device Model', 'Device Status', 'Last Data', 'Silent For', 'Issue'];
    const rows = silenceReport.map((row) => [
      row.registration_no,
      row.owner_name,
      getReportAssignedLabel(row),
      row.device_code,
      row.device_model,
      row.device_status ? 'Active' : 'Inactive',
      formatDateTime(row.last_seen),
      formatDaysSilent(row.days_since_last_data),
      row.issue
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `device_silence_report_${silenceDays}_days.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const styles = {
    container: {
  padding: isMobile ? '18px' : '30px',
  backgroundColor: '#f8fafc',
  minHeight: '100vh',
  height: '100%',
  overflowY: 'auto',
  overflowX: 'hidden',
  scrollbarWidth: 'thin',
  boxSizing: 'border-box',
  fontFamily: "'Inter', sans-serif"
},nav: {
  flex: 1,
  padding: '0 15px',
  overflowY: 'auto',
  overflowX: 'hidden',
  scrollbarWidth: 'thin'
},
    
    header: { display: 'flex', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '25px' },
    headerActions: { display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: isMobile ? 'flex-start' : 'flex-end', alignItems: 'center' },
    title: { color: '#1F3A5F', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '12px', fontSize: isMobile ? '22px' : '28px', margin: 0 },
    searchWrapper: { marginBottom: '25px', display: 'flex', justifyContent: 'flex-start' },
    searchBarContainer: { position: 'relative', width: '100%', maxWidth: isMobile ? '100%' : '450px', display: 'flex', alignItems: 'center' },
    searchInput: {
      width: '100%', padding: '14px 50px 14px 25px', fontSize: '14px', fontWeight: '500', color: '#64748b',
      backgroundColor: '#f1f5f9', border: 'none', borderRadius: '50px', outline: 'none', letterSpacing: '0.5px',
      boxShadow: 'inset 2px 2px 5px #e2e8f0, inset -3px -3px 7px #ffffff, 2px 2px 10px rgba(0,0,0,0.05)',
      transition: 'all 0.3s ease'
    },
    searchIcon: { position: 'absolute', right: '20px', color: '#94a3b8' },
    btnMain: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', backgroundColor: '#1F3A5F', color: '#fff', padding: '12px 24px', borderRadius: '14px', border: 'none', fontWeight: '700', cursor: 'pointer', height: '48px', minWidth: isMobile ? 'auto' : '160px', fontSize: '16px', boxSizing: 'border-box' },
    btnSecondary: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', backgroundColor: '#fff', color: '#475569', padding: '12px 24px', borderRadius: '14px', border: '1px solid #e2e8f0', fontWeight: '700', cursor: 'pointer', height: '48px', minWidth: isMobile ? 'auto' : '160px', fontSize: '16px', boxSizing: 'border-box' },
    overlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1200, backdropFilter: 'blur(2px)' },
    modal: { backgroundColor: '#fff', width: isMobile ? 'calc(100% - 24px)' : '800px', maxHeight: '90vh', overflowY: 'auto', borderRadius: isMobile ? '18px' : '25px', padding: isMobile ? '22px' : '40px', position: 'relative', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' },
    formGrid: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', columnGap: '25px', rowGap: '20px' },
    footer: { display: 'flex', justifyContent: 'flex-end', gap: '15px', marginTop: '35px', flexWrap: 'wrap' },
    btnCancel: { padding: '10px 25px', borderRadius: '8px', border: 'none', backgroundColor: '#f1f5f9', color: '#475569', fontWeight: '600', cursor: 'pointer', height: '44px' },
    reportModal: { backgroundColor: '#fff', width: isMobile ? 'calc(100vw - 24px)' : 'min(1120px, calc(100vw - 340px))', maxWidth: isMobile ? 'calc(100vw - 24px)' : 'calc(100vw - 340px)', maxHeight: '88vh', overflow: 'hidden', borderRadius: isMobile ? '18px' : '24px', padding: 0, position: 'relative', boxShadow: '0 24px 60px rgba(15,23,42,0.28)', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' },
    reportHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', padding: isMobile ? '18px 18px 0' : '24px 28px 0', flexShrink: 0, flexWrap: 'wrap' },
    reportTitle: { color: '#1F3A5F', fontWeight: '800', margin: 0, fontSize: isMobile ? '22px' : '28px', lineHeight: 1.2 },
    reportCloseBtn: { width: '36px', height: '36px', border: 'none', borderRadius: '10px', backgroundColor: '#f8fafc', color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    reportToolbar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '18px', flexWrap: 'wrap', padding: isMobile ? '18px' : '20px 28px', flexShrink: 0 },
    reportActions: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', justifyContent: isMobile ? 'flex-start' : 'flex-end', minHeight: '40px' },
    thresholdGroup: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', minWidth: 0 },
    thresholdLabel: { color: '#64748b', fontWeight: '700', fontSize: '13px', whiteSpace: 'nowrap', marginRight: '10px' },
    thresholdBtn: (active) => ({
      height: '40px', minWidth: '72px', padding: '0 14px', borderRadius: '12px', border: active ? '1px solid #1F3A5F' : '1px solid #e2e8f0',
      backgroundColor: active ? '#1F3A5F' : '#fff', color: active ? '#fff' : '#475569',
      fontWeight: '700', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap'
    }),
    reportActionBtn: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', backgroundColor: '#fff', color: '#475569', padding: '0 20px', borderRadius: '12px', border: '1px solid #e2e8f0', fontWeight: '700', cursor: 'pointer', height: '42px', minWidth: isMobile ? 'auto' : '150px', boxSizing: 'border-box', whiteSpace: 'nowrap', fontSize: '14px' },
    reportTableWrap: { overflow: 'auto', margin: isMobile ? '0 18px 18px' : '0 28px 28px', border: '1px solid #e2e8f0', borderRadius: '12px', maxHeight: isMobile ? '58vh' : '62vh', flex: 1 },
    reportTh: { textAlign: 'left', padding: '14px 18px', backgroundColor: '#1F3A5F', color:  '#ffffff', fontSize: '13px', fontWeight: '800', textTransform: 'uppercase', whiteSpace: 'normal', position: 'sticky', top: 0, zIndex: 1, wordBreak: 'break-word' },
    reportTd: { padding: '15px 18px', verticalAlign: 'middle', whiteSpace: 'normal', wordBreak: 'break-word' },
    issueBadge: (issue) => ({
      padding: '6px 12px', borderRadius: '20px', fontWeight: '700', fontSize: '13px',
      backgroundColor: issue === 'Device inactive' ? '#fef2f2' : issue === 'No telemetry received' ? '#fff7ed' : '#fefce8',
      color: issue === 'Device inactive' ? '#b91c1c' : issue === 'No telemetry received' ? '#c2410c' : '#a16207',
      border: `1px solid ${issue === 'Device inactive' ? '#ef4444' : issue === 'No telemetry received' ? '#f97316' : '#eab308'}`
    })
  };

  return (
    <div style={styles.container}>
      <style>{`
      tr:hover td { background-color: #f0f4ff !important; transition: 0.2s; }
    `}</style>
      <AppNotification
        notification={notification}
        confirm={deleteTargetId ? {
          title: 'Confirm Delete',
          message: 'Are you sure you want to delete this device? This action cannot be undone.',
          confirmLabel: 'Delete',
          variant: 'danger'
        } : null}
        onClose={() => setNotification(null)}
        onCancelConfirm={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
      />
      <div style={styles.header}>
        <div style={{ maxWidth: isMobile ? '100%' : '680px' }}>
          <h1 style={styles.title}><Smartphone size={32} /> Device Management</h1>
          <p
            style={{
              marginTop: '8px',
              marginBottom: 0,
              fontSize: '14px',
              color: '#64748b',
              fontWeight: '700',
              lineHeight: '1.5',
              maxWidth: '100%'
            }}
          >
            Register physical tracking hardware, configure cellular SIM numbers, and assign ownership
          </p>
        </div>
        {String(userData?.role).toLowerCase() !== 'superadmin' && (
          <div style={styles.headerActions}>
            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
            <button style={styles.btnSecondary} onClick={() => importInputRef.current?.click()}>
              <Upload size={18} strokeWidth={2.5} /> Import Excel
            </button>
            {isAdmin && (
              <button style={styles.btnSecondary} onClick={() => setReportModalOpen(true)}>
                 Inactivity Report
              </button>
            )}
            <button style={styles.btnMain} onClick={() => openModal('add')}>
              <Plus size={20} strokeWidth={2.5} /> Add New Device
            </button>
          </div>
        )}
      </div>

      <div style={styles.searchWrapper}>
        <div style={styles.searchBarContainer}>
          <input
            style={styles.searchInput}
            placeholder="SEARCH DEVICES ..."
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
          />
          <Search size={22} style={styles.searchIcon} />
        </div>
      </div>

      <div style={styles.tableCard}>
        <table style={{ width: '100%', maxWidth: '100%', borderCollapse: 'collapse', tableLayout: 'auto' }}>
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9', textAlign: 'left' }}>
              <th style={thStyle}>DEVICE ID</th>
              <th style={thStyle}>MODEL</th>
              <th style={thStyle}>MOBILE NO</th>
              <th style={thStyle}>ASSIGNED USER</th>
              <th style={thStyle}>STATUS</th>
              <th style={thStyle}>KM TRAVELLED</th>
              <th style={thStyle}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {filteredDevices.length > 0 ? (
              filteredDevices.map((d) => (
                <tr key={d.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={tdStyle}><b>{d.device_id}</b></td>
                  <td style={tdStyle}>{d.device_model}</td>
                  <td style={tdStyle}>{d.mobile_number || '-'}</td>
                  <td style={tdStyle}>{getAssignedUserLabel(d)}</td>
                  <td style={tdStyle}>
                    <span
                      style={{
                        padding: '6px 12px',
                        borderRadius: '20px',
                        fontWeight: '700',
                        fontSize: '14px',
                        backgroundColor: d.status ? '#f0fdf4' : '#fef2f2',
                        color: d.status ? '#15803d' : '#b91c1c',
                        border: `1px solid ${d.status ? '#22c55e' : '#ef4444'}`
                      }}
                    >
                      {d.status ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={tdStyle}>{Number(d.km_travelled || 0).toFixed(2)} km</td>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', gap: '20px' }}>
                      <Eye size={19} color="#6366f1" cursor="pointer" onClick={() => openModal('view', d)} />
                      {String(userData?.role).toLowerCase() !== 'superadmin' && (
                        <Pencil size={19} color="#3b82f6" cursor="pointer" onClick={() => openModal('edit', d)} />
                      )}
                      {String(userData?.role).toLowerCase() !== 'superadmin' && (
                        <Trash2 size={19} color="#ef4444" cursor="pointer" onClick={() => handleDelete(d.id)} />
                      )}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              renderNoResultsRow()
            )}
          </tbody>
        </table>
      </div>

      {isAdmin && reportModalOpen && (
        <div style={styles.overlay}>
          <div style={styles.reportModal}>
            <div style={styles.reportHeader}>
              <h2 style={styles.reportTitle}>Device Inactivity Report</h2>
              <button type="button" title="Close" style={styles.reportCloseBtn} onClick={() => setReportModalOpen(false)}>
                <X size={22} />
              </button>
            </div>
            <div style={styles.reportToolbar}>
              <div style={styles.thresholdGroup}>
               {/* <span style={styles.thresholdLabel}>Silence threshold</span> */}
                {SILENCE_THRESHOLDS.map((d) => (
                  <button
                    key={d}
                    style={styles.thresholdBtn(silenceDays === d)}
                    onClick={() => setSilenceDays(d)}
                  >
                    {d} day{d > 1 ? 's' : ''}
                  </button>
                ))}
              </div>
              <div style={styles.reportActions}>
                <button style={styles.reportActionBtn} onClick={exportDeviceSilenceReport}>
                  <Download size={16} strokeWidth={2.5} /> Export CSV
                </button>
              </div>
            </div>

            <div style={styles.reportTableWrap}>
              <table style={{ width: '100%', maxWidth: '100%', borderCollapse: 'collapse', tableLayout: 'auto' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9', textAlign: 'left' }}>
                    <th style={styles.reportTh}>VEHICLE</th>
                    <th style={styles.reportTh}>ASSIGNED TO</th>
                    <th style={styles.reportTh}>DEVICE</th>
                    <th style={styles.reportTh}>DEVICE STATUS</th>
                    <th style={styles.reportTh}>LAST DATA</th>
                    <th style={styles.reportTh}>SILENT FOR</th>
                    <th style={styles.reportTh}>ISSUE</th>
                  </tr>
                </thead>
                <tbody>
                  {silenceLoading ? (
                    <tr>
                      <td colSpan={7} style={{ padding: '40px', textAlign: 'center', color: '#94a3b8', fontWeight: '600' }}>
                        Loading report...
                      </td>
                    </tr>
                  ) : silenceReport.length > 0 ? (
                    silenceReport.map((row) => (
                      <tr key={row.vehicle_id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={styles.reportTd}><b>{row.registration_no}</b><div style={{ fontSize: '12px', color: '#94a3b8' }}>{row.owner_name}</div></td>
                        <td style={styles.reportTd}>{getReportAssignedLabel(row)}</td>
                        <td style={styles.reportTd}>{row.device_code}<div style={{ fontSize: '12px', color: '#94a3b8' }}>{row.device_model}</div></td>
                        <td style={styles.reportTd}>
                          <span style={{
                            padding: '6px 12px', borderRadius: '20px', fontWeight: '700', fontSize: '13px',
                            backgroundColor: row.device_status ? '#f0fdf4' : '#fef2f2',
                            color: row.device_status ? '#15803d' : '#b91c1c',
                            border: `1px solid ${row.device_status ? '#22c55e' : '#ef4444'}`
                          }}>
                            {row.device_status ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={styles.reportTd}>{formatDateTime(row.last_seen)}</td>
                        <td style={styles.reportTd}>{formatDaysSilent(row.days_since_last_data)}</td>
                        <td style={styles.reportTd}>
                          <span style={styles.issueBadge(row.issue)}>{row.issue}</span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} style={{ padding: '40px', textAlign: 'center', color: '#94a3b8', fontWeight: '600' }}>
                        No silent devices for the last {silenceDays} day{silenceDays > 1 ? 's' : ''}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {modalMode && (
        <div style={styles.overlay}>
          <div style={styles.modal}>
            <X style={{ position: 'absolute', right: '30px', top: '30px', cursor: 'pointer', color: '#94a3b8' }} onClick={() => setModalMode(null)} />
            <h2 style={{ color: '#1F3A5F', marginBottom: '30px', fontWeight: '800' }}>
              {modalMode === 'view' ? 'Device Details' : modalMode === 'add' ? 'Register New Device' : 'Edit Device'}
            </h2>
            <form onSubmit={handleSave}>
              <div style={styles.formGrid}>
                <UnifiedInput label="Device ID" value={formData.deviceId} mode={modalMode} onChange={(e) => setFormData({ ...formData, deviceId: e.target.value })} required />
                <UnifiedInput label="Device Type" value={formData.deviceType} mode={modalMode} onChange={(e) => setFormData({ ...formData, deviceType: e.target.value })} required />
                <UnifiedInput label="Mobile Number" value={formData.mobileNumber} mode={modalMode} onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })} max="10" required />
                <UnifiedInput label="IMEI Number" value={formData.imeiNumber} mode={modalMode} onChange={(e) => setFormData({ ...formData, imeiNumber: e.target.value })} max="15" required />
                <UnifiedInput label="Device Model" value={formData.deviceModel} mode={modalMode} onChange={(e) => setFormData({ ...formData, deviceModel: e.target.value })} required />
                <UserSelect
                  label="Assign To User (optional)"
                  value={formData.assignedUserId}
                  users={assignableUsers}
                  mode={modalMode}
                  onChange={(e) => setFormData({ ...formData, assignedUserId: e.target.value })}
                  required={false}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={labelStyle}>Status</label>
                  {modalMode === 'view' ? (
                    <div style={{ ...boxStyle, backgroundColor: '#fcfcfc', fontWeight: '600' }}>{formData.status ? 'Active' : 'Inactive'}</div>
                  ) : (
                    <select style={boxStyle} value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value === 'true' })}>
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  )}
                </div>
              </div>
              <div style={styles.footer}>
                <button type="button" onClick={() => setModalMode(null)} style={styles.btnCancel}>
                  {modalMode === 'view' ? 'Close' : 'Cancel'}
                </button>
                {modalMode !== 'view' && <button type="submit" style={styles.btnMain}>Submit</button>}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const getAssignedUserLabel = (device) => {
  return device.associated_full_name?.trim() || device.associated_username || 'Not assigned';
};

const thStyle = { textAlign: 'left', padding: '18px 20px', backgroundColor: '#1F3A5F', color:  '#ffffff', fontSize: '14px', fontWeight: 'bold', textTransform: 'uppercase' };
const tdStyle = { padding: '18px' };
const labelStyle = { fontSize: '13px', color: '#64748b', fontWeight: '600' };
const boxStyle = { width: '100%', height: '44px', padding: '0 15px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', color: '#334155', outline: 'none', boxSizing: 'border-box', display: 'flex', alignItems: 'center', backgroundColor: '#fff', fontFamily: "'Inter', sans-serif", fontWeight: '500' };

const UnifiedInput = ({ label, value, mode, onChange, max, required, type = 'text' }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
    <label style={labelStyle}>{label}</label>
    {mode === 'view' ? (
      <div style={{ ...boxStyle, backgroundColor: '#fcfcfc', color: '#1e293b' }}>{value || '-'}</div>
    ) : (
      <input type={type} value={value || ''} onChange={onChange} maxLength={max} required={required} style={boxStyle} />
    )}
  </div>
);

const UserSelect = ({ label, value, users, mode, onChange, required }) => {
  const selectedUser = users.find((user) => String(user.client_id) === String(value));
  const selectedLabel = selectedUser
    ? selectedUser.full_name?.trim() || selectedUser.username
    : '-';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <label style={labelStyle}>{label}</label>
      {mode === 'view' ? (
        <div style={{ ...boxStyle, backgroundColor: '#fcfcfc', color: '#1e293b' }}>{selectedLabel}</div>
      ) : (
        <select
          value={value || ''}
          onChange={onChange}
          required={required && mode !== 'view'}
          disabled={mode === 'view'}
          style={boxStyle}
        >
          <option value="">Select User</option>
          {users.map((user) => {
            const name = user.full_name?.trim() || user.username;
            return (
              <option key={user.client_id} value={user.client_id}>
                {name} ({user.username})
              </option>
            );
          })}
        </select>
      )}
    </div>
  );
};

export default DeviceManagement;
