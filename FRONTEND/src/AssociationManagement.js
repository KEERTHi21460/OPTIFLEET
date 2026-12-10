import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { Plus, Pencil, Trash2, X, Link as LinkIcon, Eye, Search } from 'lucide-react';
import AppNotification from './components/AppNotification';
import useViewport from './useViewport';

const BASE      = process.env.REACT_APP_API_BASE_URL;
const ADMIN_API = `${BASE}/api/admin-associations`; 
const USER_API  = `${BASE}/api/associations`;

const AssociationManagement = ({ userData, userRole }) => {
  const { isMobile } = useViewport();
  const isAdmin = userRole && userRole.toLowerCase() === "admin";
  const [associationType, setAssociationType] = useState('vehicle-device');

  const [associations, setAssociations] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [availableDevices, setAvailableDevices] = useState([]);
  const [filteredDrivers, setFilteredDrivers] = useState([]);
  const [modalMode, setModalMode] = useState(null);
  const [formData, setFormData] = useState({});
  const [loading, setLoading] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notification, setNotification] = useState(null);
  const [deleteTargetId, setDeleteTargetId] = useState(null);

  // HEADERS//
  const getHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'x-client-id': userData?.client_id ?? userData?.id,
      'x-role': userRole?.toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  };

  const showNotification = (message, type = 'error', mode = 'modal') => {
    setNotification({ message, type, mode });
  };

  useEffect(() => {
    fetchAssociations();
  }, [associationType, userData, userRole]);

  // FETCH TABLE DATA //
  const fetchAssociations = async () => {
    try {
      if (isAdmin && associationType === 'vehicle-device') {
        const res = await axios.get(ADMIN_API, { headers: getHeaders() });
        setAssociations(res.data.data);
      } else {
        const res = await axios.get(USER_API, { headers: getHeaders() });
        setAssociations(res.data);
      }
    } catch (err) { console.error("fetchAssociations error:", err.response?.data || err); }
  };

  // FETCH DROPDOWNS //
  const fetchDropdowns = async (currentAssociationId = null) => {
    try {
      const query = currentAssociationId ? `?currentAssociationId=${currentAssociationId}` : '';

      if (isAdmin && associationType === 'vehicle-device') {
        const [vRes, dRes] = await Promise.all([
          axios.get(`${ADMIN_API}/vehicles${query}`, { headers: getHeaders() }),
          axios.get(`${ADMIN_API}/available-devices${query}`, { headers: getHeaders() })
        ]);
        setVehicles(vRes.data.data);
        setAvailableDevices(dRes.data.data);
      } else {
        const h = { headers: getHeaders() };
        const [vRes, dRes] = await Promise.all([
          axios.get(`${USER_API}/vehicles-with-device${query}`, h),
          axios.get(`${USER_API}/drivers${query}`, h)
        ]);
        setVehicles(vRes.data);
        setFilteredDrivers(dRes.data);
      }
    } catch (err) { console.error("fetchDropdowns error:", err.response?.data || err); }
  };

  // VEHICLE CHANGE//
  const handleVehicleChange = (vId) => {
    if (!vId) return;
    const selectedV = vehicles.find(v => String(v.vehicle_id) === String(vId));
    if (selectedV) {
      setFormData(prev => ({
        ...prev,
        vehicleId: String(vId),
        deviceId: selectedV.device_id,
        deviceCode: selectedV.device_code,
        driverId: ''
      }));
    }
  };

  const handleAdminVehicleChange = (vId) => {
    setFormData(prev => ({
      ...prev,
      vehicle_id: vId,
      device_id: ''
    }));
  };

  // OPEN MODAL //
  const openModal = async (mode, item = null) => {
    setModalMode(mode);
    if (item && (mode === 'edit' || mode === 'view')) {
      setFormData({
        id: item.id,
        vehicle_id: String(item.vehicle_id || ''),
        device_id: String(item.device_id || ''),
        registration_no: item.registration_no,
        device_code: item.device_code,
        vehicleId: String(item.vehicle_id || ''),
        deviceId: item.device_id,
        deviceCode: item.device_code,
        driverId: String(item.driver_id || ''),
        driverName: item.driver_name,
        country: item.country || 'India',
        status: item.needs_driver ? 'true' : String(item.status),
        needsDriver: Boolean(item.needs_driver)
      });
      if (mode === 'edit') await fetchDropdowns(item.id);
    } else {
      setFormData({
        vehicle_id: '', device_id: '',
        vehicleId: '', deviceId: '', deviceCode: '',
        driverId: '', country: 'India', status: 'true'
      });
      setFilteredDrivers([]);
      await fetchDropdowns();
    }
  };

  // SAVE // 
  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isAdmin && associationType === 'vehicle-device') {
        const payload = {
          vehicle_id: parseInt(formData.vehicle_id),
          device_id: parseInt(formData.device_id),
        };
        if (modalMode === 'add') await axios.post(ADMIN_API, payload, { headers: getHeaders() });
        else await axios.put(`${ADMIN_API}/${formData.id}`, payload, { headers: getHeaders() });
      } else {
        const payload = {
          vehicleId: parseInt(formData.vehicleId),
          deviceId: parseInt(formData.deviceId),
          driverId: parseInt(formData.driverId),
          country: formData.country,
          status: formData.status === 'true'
        };
        const h = { headers: getHeaders() };
        if (modalMode === 'add' || formData.needsDriver) await axios.post(`${USER_API}/create`, payload, h);
        else await axios.put(`${USER_API}/${formData.id}`, payload, h);
      }
      fetchAssociations();
      setModalMode(null);
      showNotification('Association saved successfully.', 'success', 'toast');
    } catch (err) {
      showNotification(err.response?.data?.message || "Save failed.");
    } finally { setLoading(false); }
  };

  //DELETE //
  const handleDelete = (id) => {
    setDeleteTargetId(id);
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      if (isAdmin && associationType === 'vehicle-device') await axios.delete(`${ADMIN_API}/${deleteTargetId}`, { headers: getHeaders() });
      else await axios.delete(`${USER_API}/${deleteTargetId}`, { headers: getHeaders() });
      fetchAssociations();
      setDeleteTargetId(null);
      showNotification('Association removed successfully.', 'success', 'toast');
    } catch (err) { showNotification("Delete failed."); }
  };

  // SEARCH FILTER //
  const filteredAssociations = useMemo(() => {
    const search = globalSearch.toLowerCase();
    return associations.filter(a =>
      (a.registration_no || '').toLowerCase().includes(search) ||
      (a.device_code || '').toLowerCase().includes(search) ||
      (a.driver_name || '').toLowerCase().includes(search) ||
      (a.vehicle_make || '').toLowerCase().includes(search) ||
      (a.vehicle_model || '').toLowerCase().includes(search)
    );
  }, [associations, globalSearch]);

  const selectedVehicleForDriver = vehicles.find(v => String(v.vehicle_id) === String(formData.vehicleId || ''));

  const adminDeviceOptions = useMemo(() => {
    if (!formData.vehicle_id) return [];
    const selectedV = vehicles.find(v => String(v.id) === String(formData.vehicle_id));
    if (!selectedV || !selectedV.client_id) return [];
    return availableDevices.filter(d => String(d.associated_user_id) === String(selectedV.client_id));
  }, [formData.vehicle_id, vehicles, availableDevices]);

  const driverOptions = useMemo(() => {
    if (!selectedVehicleForDriver || !selectedVehicleForDriver.client_id) return [];
    return filteredDrivers.filter(d => String(d.client_id) === String(selectedVehicleForDriver.client_id));
  }, [selectedVehicleForDriver, filteredDrivers]);

  // STYLES //
  const styles = {
   container: { 
  padding: isMobile ? '18px' : '30px', 
  backgroundColor: '#f8fafc', 
  minHeight: '100vh',
  height: '100%',
  overflowY: 'auto',
  overflowX: 'hidden',
  scrollbarWidth: 'thin',
  fontFamily: "'Inter', sans-serif" 
},
    header: { display: 'flex', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '30px' },
    title: { color: '#1F3A5F', margin: 0, fontWeight: '800', display: 'flex', alignItems: 'center', gap: '12px', fontSize: isMobile ? '22px' : '28px' },
    searchWrapper: { marginBottom: '25px', display: 'flex', justifyContent: 'flex-start' },
    topBar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', marginBottom: '25px', flexWrap: 'wrap' },
    segment: { display: 'inline-flex', flexWrap: isMobile ? 'wrap' : 'nowrap', backgroundColor: '#e2e8f0', padding: '4px', borderRadius: '14px', gap: '4px' },
    segmentButton: (active) => ({
      border: 'none',
      borderRadius: '10px',
      padding: '10px 18px',
      cursor: 'pointer',
      backgroundColor: active ? '#1F3A5F' : 'transparent',
      color: active ? '#fff' : '#475569',
      fontWeight: '800',
      fontSize: '12px'
    }),
    searchBarContainer: { position: 'relative', width: '100%', maxWidth: isMobile ? '100%' : '450px', display: 'flex', alignItems: 'center' },
    searchInput: { width: '100%', padding: '14px 50px 14px 25px', fontSize: '14px', fontWeight: '500', color: '#64748b', backgroundColor: '#f1f5f9', border: 'none', borderRadius: '50px', outline: 'none', letterSpacing: '0.5px', boxShadow: 'inset 2px 2px 5px #e2e8f0, inset -3px -3px 7px #ffffff, 2px 2px 10px rgba(0,0,0,0.05)' },
    searchIcon: { position: 'absolute', right: '20px', color: '#94a3b8' },
    btnPrimary: { display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', backgroundColor: '#1F3A5F', color: '#fff', border: 'none', borderRadius: '14px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px', height: '48px' },
    tableCard: { backgroundColor: '#fff', borderRadius: '20px', boxShadow: '0 10px 25px rgba(0,0,0,0.05)', overflowX: 'auto', overflowY: 'hidden' },
    th: { padding: '18px 20px', backgroundColor: '#1F3A5F', color: '#ffffff', fontSize: '13px', fontWeight: 'bold', textAlign: 'left', textTransform: 'uppercase' },
    td: { padding: '18px 20px', borderBottom: '1px solid #f1f5f9', color: '#1e293b' },
    overlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(31, 58, 95, 0.4)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
    modal: { backgroundColor: '#fff', width: isMobile ? 'calc(100% - 24px)' : '700px', maxHeight: '90vh', borderRadius: isMobile ? '18px' : '30px', overflowY: 'auto', overflowX: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.2)' },
    modalHeader: { backgroundColor: '#1F3A5F', color: '#fff', padding: isMobile ? '16px 20px' : '20px 30px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
    body: { padding: isMobile ? '20px' : '35px', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '25px' },
    label: { display: 'block', marginBottom: '8px', textTransform: 'uppercase', fontSize: '11px', color: '#64748b', fontWeight: '700' },
    input: { width: '100%', height: '48px', padding: '12px 18px', borderRadius: '12px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '14px', fontFamily: "'Inter', sans-serif", fontWeight: '500', color: '#334155', outline: 'none', boxSizing: 'border-box' },
    readBox: { width: '100%', height: '48px', padding: '12px 18px', borderRadius: '12px', border: '1px solid #ddd', backgroundColor: '#f8fafc', color: '#334155', fontSize: '14px', fontFamily: "'Inter', sans-serif", fontWeight: '500', boxSizing: 'border-box', display: 'flex', alignItems: 'center' },
  };

  // RENDER //
  return (
    <div style={styles.container}>
      <style>{`
      tr:hover td { background-color: #f0f4ff !important; transition: 0.2s; }
    `}</style>
      <AppNotification
        notification={notification}
        confirm={deleteTargetId ? {
          title: 'Confirm Delete',
          message: 'Are you sure you want to remove this association? This action cannot be undone.',
          confirmLabel: 'Delete',
          variant: 'danger'
        } : null}
        onClose={() => setNotification(null)}
        onCancelConfirm={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
      />

      {/* HEADER */}
     <div style={styles.header}>
      <div>
  <h2 style={{ color: '#1F3A5F', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '12px', fontSize: isMobile ? '22px' : '28px', margin: 0 }}>
    <LinkIcon size={32} /> Association Management</h2>
      <p
      style={{
        marginTop: '8px',
        marginLeft: '44px',
        fontSize: '14px',
        color: '#64748b',
        fontWeight: '700'
      }}
    >
      Register physical tracking hardware, configure cellular SIM numbers, and assign ownership
    </p>
   </div>
  {(userRole || userData?.role || '').toLowerCase() !== 'superadmin' && (
    <button style={styles.btnPrimary} onClick={() => openModal('add')}>
      <Plus size={20} strokeWidth={2.5} /> New Association
    </button>
  )}
</div>

      {isAdmin && (
        <div style={styles.topBar}>
          <div style={styles.segment}>
            <button
              type="button"
              style={styles.segmentButton(associationType === 'vehicle-device')}
              onClick={() => {
                setAssociationType('vehicle-device');
                setModalMode(null);
                setGlobalSearch('');
              }}
            >
              Vehicle to Device Association
            </button>
            <button
              type="button"
              style={styles.segmentButton(associationType === 'vehicle-driver')}
              onClick={() => {
                setAssociationType('vehicle-driver');
                setModalMode(null);
                setGlobalSearch('');
              }}
            >
              Vehicle to Driver Association
            </button>
          </div>
        </div>
      )}

      {/* SEARCH */}
      <div style={styles.searchWrapper}>
        <div style={styles.searchBarContainer}>
          <input
            style={styles.searchInput}
            placeholder="SEARCH ASSOCIATIONS..."
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
          />
          <Search size={22} style={styles.searchIcon} />
        </div>
      </div>

      {/* TABLE */}
      <div style={styles.tableCard}>
        <table style={{ width: '100%', minWidth: isMobile ? '720px' : '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={styles.th}>VEHICLE</th>
              {isAdmin && associationType === 'vehicle-device' && <th style={styles.th}>MAKE / MODEL</th>}
              <th style={styles.th}>DEVICE</th>
              <th style={styles.th}>KM TRAVELLED</th>
              {(!isAdmin || associationType === 'vehicle-driver') && <th style={styles.th}>DRIVER</th>}
              {(!isAdmin || associationType === 'vehicle-driver') && <th style={styles.th}>STATUS</th>}
              <th style={styles.th}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {filteredAssociations.length > 0 ? filteredAssociations.map(a => (
              <tr key={a.id}>
                <td style={styles.td}><b>{a.registration_no}</b></td>
                {isAdmin && associationType === 'vehicle-device' && <td style={styles.td}>{a.vehicle_make} {a.vehicle_model}</td>}
                <td style={styles.td}>{a.device_code}</td>
                <td style={styles.td}>{Number(a.km_travelled || 0).toFixed(2)} km</td>
                {(!isAdmin || associationType === 'vehicle-driver') && (
                  <td style={styles.td}>
                    {a.driver_name || <span style={{ color: '#f59e0b', fontWeight: '800' }}>Pending driver</span>}
                  </td>
                )}
                {(!isAdmin || associationType === 'vehicle-driver') && (
                  <td style={styles.td}>
                    <span style={{ color: a.needs_driver ? '#f59e0b' : a.status ? '#10b981' : '#ef4444', fontWeight: '800' }}>
                      {a.needs_driver ? 'Pending Driver' : a.status ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                )}
                <td style={styles.td}>
                  <div style={{ display: 'flex', gap: '20px' }}>
                    <Eye size={20} cursor="pointer" color="#6366f1" onClick={() => openModal('view', a)} />
                    {(userRole || userData?.role || '').toLowerCase() !== 'superadmin' && (
                      <Pencil size={20} cursor="pointer" color="#3b82f6" onClick={() => openModal('edit', a)} />
                    )}
                    {!a.needs_driver && (userRole || userData?.role || '').toLowerCase() !== 'superadmin' && <Trash2 size={20} cursor="pointer" color="#ef4444" onClick={() => handleDelete(a.id)} />}
                  </div>
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={isAdmin && associationType === 'vehicle-device' ? 5 : 6} style={{ padding: '50px', textAlign: 'center', color: '#94a3b8' }}>
                  No associations found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* MODAL */}
      {modalMode && (
        <div style={styles.overlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0 }}>
                {modalMode === 'view' ? 'View Association' : modalMode === 'edit' ? 'Edit Association' : 'New Association'}
              </h3>
              <X cursor="pointer" onClick={() => setModalMode(null)} />
            </div>

            <form onSubmit={handleSave}>
              <div style={styles.body}>

                {/* VEHICLE */}
                <div>
                  <label style={styles.label}>1. Vehicle Registration</label>
                  {modalMode === 'view' ? (
                    <div style={styles.readBox}>{formData.registration_no || formData.registrationNo}</div>
                  ) : isAdmin && associationType === 'vehicle-device' ? (
                    <select style={styles.input} value={formData.vehicle_id} onChange={(e) => handleAdminVehicleChange(e.target.value)} required>
                      <option value="">Select Vehicle</option>
                      {vehicles.map(v => (
                        <option key={v.id} value={String(v.id)}>
                          {v.registration_no} — {v.vehicle_make} {v.vehicle_model}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select style={styles.input} value={String(formData.vehicleId || '')} onChange={(e) => handleVehicleChange(e.target.value)} required>
                      <option value="">Select Vehicle</option>
                      {vehicles.map(v => (
                        <option key={v.vehicle_id} value={String(v.vehicle_id)}>{v.registration_no}</option>
                      ))}
                    </select>
                  )}
                </div>

                {/* DEVICE */}
                <div>
                  <label style={styles.label}>2. Device</label>
                  {modalMode === 'view' ? (
                    <div style={styles.readBox}>{formData.device_code || formData.deviceCode || '---'}</div>
                  ) : isAdmin && associationType === 'vehicle-device' ? (
                    <select
                      style={styles.input}
                      value={formData.device_id}
                      onChange={(e) => setFormData({ ...formData, device_id: e.target.value })}
                      required
                      disabled={!formData.vehicle_id}
                    >
                      <option value="">Select Device</option>
                      {adminDeviceOptions.map(d => (
                        <option key={d.id} value={String(d.id)}>
                          {d.device_code} — {d.device_model}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div style={styles.readBox}>{formData.deviceCode || '---'}</div>
                  )}
                </div>

                {/* DRIVER */}
                {(!isAdmin || associationType === 'vehicle-driver') && (
                  <div>
                    <label style={styles.label}>3. Assigned Driver</label>
                    {modalMode === 'view' ? (
                      <div style={styles.readBox}>{formData.driverName || 'Pending driver'}</div>
                    ) : (
                      <select
                        style={styles.input}
                        value={String(formData.driverId || '')}
                        onChange={(e) => setFormData({ ...formData, driverId: e.target.value })}
                        required
                        disabled={!formData.vehicleId}
                      >
                        <option value="">Select Driver</option>
                        {driverOptions.map(d => (
                          <option key={d.driver_id} value={String(d.driver_id)}>
                            {d.driver_name}{isAdmin && d.assigned_to_name ? ` - ${d.assigned_to_name}` : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {/* STATUS */}
                {(!isAdmin || associationType === 'vehicle-driver') && (
                  <div>
                    <label style={styles.label}>4. Operational Status</label>
                    {modalMode === 'view' ? (
                      <div style={styles.readBox}>{formData.status === 'true' ? 'Active' : 'Inactive'}</div>
                    ) : (
                      <select style={styles.input} value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })}>
                        <option value="true">Active</option>
                        <option value="false">Inactive</option>
                      </select>
                    )}
                  </div>
                )}

              </div>

              {/* FOOTER */}
              <div style={{ padding: isMobile ? '18px 20px' : '25px 35px', borderTop: '1px solid #eee', display: 'flex', justifyContent: 'flex-end', gap: '15px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setModalMode(null)} style={{ padding: '12px 30px', borderRadius: '12px', border: '1px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: '700', cursor: 'pointer' }}>
                  Close
                </button>
                {modalMode !== 'view' && (
                  <button type="submit" style={{ ...styles.btnPrimary, height: '46px' }}>
                    {loading ? "Saving..." : "Submit"}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AssociationManagement;
