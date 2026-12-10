import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import { Plus, Pencil, Trash2, X, Camera, Truck, Eye, Search, Upload } from 'lucide-react';
import useViewport from './useViewport';

const toImgSrc = (b64) => {
  if (!b64) return null;
  if (b64.startsWith('data:')) return b64;
  return `data:image/jpeg;base64,${b64}`;
};
const BASE = process.env.REACT_APP_API_BASE_URL;
const API_URL = `${BASE}/api/vehicles`;
const SOCKET_URL = BASE;
const CLIENTS_URL = `${BASE}/api/users/clients`;
const USERS_URL = `${BASE}/api/users`;

const normalizeAlphaNumericUpper = (value, maxLength) =>
  String(value || '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, maxLength);

const normalizeVehicleRegNo = (value) => normalizeAlphaNumericUpper(value, 10);
const normalizeChassisNo = (value) => normalizeAlphaNumericUpper(value, 17);

const isValidVehicleRegNo = (value) => {
  const normalized = normalizeVehicleRegNo(value);
  const stateSeriesPattern = /^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$/;
  const bharatSeriesPattern = /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/;
  return stateSeriesPattern.test(normalized) || bharatSeriesPattern.test(normalized);
};

const isValidChassisNo = (value) => /^[A-Z0-9]{17}$/.test(normalizeChassisNo(value));

const escapeCsvCell = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const buildCsv = (headers, rows, title = null) => [
  ...(title ? [[title].map(escapeCsvCell).join(',')] : []),
  headers.map(escapeCsvCell).join(','),
  ...rows.map((row) => row.map(escapeCsvCell).join(',')),
].join('\r\n');

const downloadCsv = (csv, filename) => {
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

const formatReportDate = (value) => {
  if (!value) return '';
  return String(value).slice(0, 10);
};

const formatVehicleStatus = (value) => {
  if (value === false) return 'INACTIVE';
  const text = String(value ?? '').trim().toLowerCase();
  if (['false', 'inactive', '0', 'disabled'].includes(text)) return 'INACTIVE';
  return 'ACTIVE';
};

const VehicleManagement = ({ userData }) => {
  const { isMobile } = useViewport();
  const [vehicles, setVehicles] = useState([]);
  const [clients, setClients] = useState([]);
  const [globalSearch, setGlobalSearch] = useState('');
  const [modalMode, setModalMode] = useState(null);
  const [formData, setFormData] = useState({});
  const [loading, setLoading] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [notification, setNotification] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [fullScreenImage, setFullScreenImage] = useState(null);
  const importInputRef = useRef(null);
  const userRole = String(userData?.role || '').toLowerCase();
  const isAdmin = userRole === 'admin';

  const focusField = (fieldName) => {
    const target = document.getElementById(fieldName);
    if (target && typeof target.focus === 'function') {
      target.focus();
    }
  };


  

 
  useEffect(() => {
    if (!notification) return undefined;

    const timeoutId = setTimeout(() => {
      setNotification(null);
    }, 3000);

    return () => clearTimeout(timeoutId);
  }, [notification]);

  const getHeaders = useCallback(() => {
    const token = localStorage.getItem('token');
    return {
      'x-client-id': String(userData?.client_id || userData?.id || 1),
      'x-role': (userData?.role || "admin").toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  }, [userData]);
  const fetchVehicles = useCallback(async () => {
  try {
    const res = await axios.get(API_URL, { headers: getHeaders() });
    if (Array.isArray(res.data)) {
      setVehicles(res.data);
    }
  } catch (err) {
    console.error("Fetch error:", err);
  }
  }, [getHeaders]);

  useEffect(() => {
    if (!userData?.client_id && !userData?.id && !userData?.role) return undefined;

    const socket = io(SOCKET_URL);
    socket.on('vehicles:changed', fetchVehicles);
    const refreshInterval = window.setInterval(fetchVehicles, 5000);
    return () => {
      window.clearInterval(refreshInterval);
      socket.off('vehicles:changed', fetchVehicles);
      socket.disconnect();
    };
  }, [userData, fetchVehicles]);

  const fetchClients = useCallback(async () => {
    try {
      const res = await axios.get(CLIENTS_URL, { headers: getHeaders() });
      if (Array.isArray(res.data)) {
        setClients(res.data);
      }
    } catch (err) {
      try {
        const fallbackRes = await axios.get(USERS_URL, { headers: getHeaders() });
        if (Array.isArray(fallbackRes.data)) {
          const normalizedClients = fallbackRes.data
            .filter(user => (user.role || '').toLowerCase() === 'user')
            .map(user => ({
              id: user.client_id || user.id,
              name: user.full_name || user.username || user.email || 'Unnamed User'
            }));
          setClients(normalizedClients);
        }
      } catch (fallbackErr) {
        console.error("Failed to fetch clients:", fallbackErr);
      }
    }
  }, [getHeaders]);

  useEffect(() => {
    if (userData?.client_id || userData?.id || userData?.role) {
      fetchVehicles();
    }
    if (isAdmin) {
      fetchClients();
    }
  }, [userData, isAdmin, fetchVehicles, fetchClients]);

const exportVehicleReport = async () => {
  try {
    const headers = [
      'Vehicle ID',
      'Registration Number',
      'Date of Registration',
      'Chassis Number',
      'Owner Name',
      'Vehicle Make',
      'Vehicle Model',
      'Fuel Type',
      'Insurance Validity',
      'Status',
    ];
    const rows = filteredVehicles.map((v) => [
      v.id || '',
      v.registration_no || '',
      formatReportDate(v.date_of_registration),
      v.chassis_number || '',
      v.owner_name || '',
      v.vehicle_make || '',
      v.vehicle_model || '',
      v.fuel_type || '',
      formatReportDate(v.insurance_date),
      formatVehicleStatus(v.status),
    ]);
    const fileName = fromDate && toDate
      ? `vehicle_report_${fromDate}_to_${toDate}.csv`
      : 'vehicle_report.csv';
    const generatedAt = new Date().toLocaleString();
    downloadCsv(buildCsv(headers, rows, `# Vehicle Master Report - Generated: ${generatedAt}`), fileName);
  } catch (err) {
    showNotification('Export failed', 'error', 'modal');
  }
}; 

const getClientName = useCallback((clientId) => {
    if (!clientId) return 'Not Assigned';
    const client = clients.find(c => String(c.id) === String(clientId));
    return client ? client.name : `Client #${clientId}`;
}, [clients]);

  const closeNotification = () => setNotification(null);

  const showNotification = (message, type = 'error', mode = 'modal') => {
    setNotification({ message, type, mode });
  };

  const clearFieldError = (fieldName) => {
    setFormErrors((prev) => {
      if (!prev[fieldName]) return prev;
      const updated = { ...prev };
      delete updated[fieldName];
      return updated;
    });
  };

  const cancelDelete = () => setDeleteTargetId(null);

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      await axios.delete(`${API_URL}/${deleteTargetId}`, { headers: getHeaders() });
      showNotification('Vehicle deleted successfully.', 'success', 'toast');
      setDeleteTargetId(null);
      fetchVehicles();
    } catch (err) {
      showNotification(err.response?.data?.message || 'Error deleting vehicle.', 'error', 'modal');
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const uploadData = new FormData();
    uploadData.append('file', file);

    try {
      const res = await axios.post(`${API_URL}/import`, uploadData, {
        headers: { ...getHeaders(), 'Content-Type': 'multipart/form-data' }
      });
      fetchVehicles();
      const imported = res.data?.importedCount || 0;
      const failed = res.data?.errorCount || 0;
      const firstError = res.data?.errors?.[0]?.message;
      if (imported === 0 && failed === 0) {
        showNotification('No vehicle rows were imported. Please check that the file contains vehicle data below the header row.', 'error', 'modal');
        return;
      }
      showNotification(
        `Imported ${imported} vehicle(s).${failed ? ` ${failed} failed${firstError ? `: ${firstError}` : '.'}` : ''}`,
        failed ? 'error' : 'success',
        failed ? 'modal' : 'toast'
      );
    } catch (err) {
      showNotification(err.response?.data?.message || err.response?.data?.error || 'Import failed', 'error', 'modal');
    }
  };

 const filteredVehicles = useMemo(() => {
    return vehicles.filter(v => {
      const search = globalSearch.toLowerCase();
      
      // 1. Text Search Logic (Checks multiple fields)
      const matchesSearch = 
        (v.registration_no || '').toLowerCase().includes(search) ||
        (v.owner_name || '').toLowerCase().includes(search) ||
        (v.fuel_type || '').toLowerCase().includes(search) ||
        (v.vehicle_make || '').toLowerCase().includes(search)||
        (v.vehicle_model || '').toLowerCase().includes(search) ||
(v.assigned_to_name || getClientName(v.client_id)).toLowerCase().includes(search);
      // 2. Date Filter Logic (Filters table by Registration Date)
      let matchesDate = true;
      if (fromDate || toDate) {
        const regDate = v.date_of_registration ? new Date(v.date_of_registration) : null;
        if (regDate) {
            if (fromDate && regDate < new Date(fromDate)) matchesDate = false;
            if (toDate && regDate > new Date(toDate)) matchesDate = false;
        } else {
            matchesDate = false; // Hide if dates are set but vehicle has no date
        }
      }

      return matchesSearch && matchesDate;
    });
  }, [vehicles, globalSearch, fromDate, toDate, getClientName]);



  const compressImage = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 800;
          const scaleSize = MAX_WIDTH / img.width;
          canvas.width = MAX_WIDTH;
          canvas.height = img.height * scaleSize;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.7));
        };
      };
    });
  };

  // const handlePhotoUpload = async (e) => {
  //   const file = e.target.files[0];
  //   if (file) {
  //     const compressed = await compressImage(file);
  //     setFormData(prev => ({ ...prev, photo: compressed }));
  //   }
  // };
   const handlePhotoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showNotification('Please select a valid image file.', 'error', 'modal');
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      showNotification('Selected image is too large. Please choose one under 4MB.', 'error', 'modal');
      return;
    }

    try {
      const compressed = await compressImage(file);
      setFormData(prev => ({ ...prev, photo: compressed }));
    } catch (err) {
      showNotification('Unable to process the image. Please try a different photo.', 'error', 'modal');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    setLoading(true);

    const payload = {
      registrationNo: normalizeVehicleRegNo(formData.regNo),
      dateOfRegistration: formData.regDate,
      registrationValidity: formData.regValidity,
      chassisNumber: normalizeChassisNo(formData.chassisNo),
      engineNumber: normalizeAlphaNumericUpper(formData.engineNo, 20),
      ownerName: formData.ownerName,
      vehicleMake: formData.make,
      vehicleModel: formData.model,
      manufacturingDate: formData.mfgDate,
      fuelType: formData.fuelType,
      insuranceNumber: normalizeAlphaNumericUpper(formData.insuranceNo, 20),
      insuranceDate: formData.insuranceDate,
      lastPucDate: formData.lastPucDate || null,
      pucDueOn: formData.pucDueOn || null,
      photo: formData.photo || null,
      ...(isAdmin && { clientId: formData.clientId || null })
    };

    try {
      if (modalMode === 'add') {
        await axios.post(`${API_URL}/create`, payload, { headers: getHeaders() });
      } else {
        await axios.put(`${API_URL}/${formData.id}`, payload, { headers: getHeaders() });
      }


      showNotification('Vehicle record saved successfully!', 'success', 'toast');
      fetchVehicles();
      closeModal();
    } catch (err) {
      showNotification(err.response?.data?.message || 'Error saving vehicle.', 'error', 'modal');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = (id) => {
    setDeleteTargetId(id);
  };

  const openModal = (mode, v = null) => {
    setModalMode(mode);
      console.log('clientId:', v?.client_id, 'clients:', clients); // ← ADD THIS

    if (v) {
setFormData({
        id: v.id,
        regNo: normalizeVehicleRegNo(v.registration_no),
       regDate: v.date_of_registration ? String(v.date_of_registration).slice(0, 10) : '',
regValidity: v.registration_validity ? String(v.registration_validity).slice(0, 10) : '',
        chassisNo: normalizeChassisNo(v.chassis_number),
        engineNo: normalizeAlphaNumericUpper(v.engine_number, 20),
        ownerName: v.owner_name,
        make: v.vehicle_make,
        model: v.vehicle_model,
       mfgDate: v.manufacturing_date ? String(v.manufacturing_date).slice(0, 10) : '',

        fuelType: v.fuel_type,
        insuranceNo: normalizeAlphaNumericUpper(v.insurance_number, 20),
        insuranceDate: v.insurance_date ? String(v.insurance_date).slice(0, 10) : '',
       lastPucDate: v.last_puc_date ? String(v.last_puc_date).slice(0, 10) : '',
pucDueOn: v.puc_due_on ? String(v.puc_due_on).slice(0, 10) : '',
        photo: toImgSrc(v.photo),
         clientId: v.client_id ? String(v.client_id) : '',
  clientName: v.assigned_to_name || ''
      });
    } else {
      setFormData({
        regNo: '', regDate: '', regValidity: '', chassisNo: '', engineNo: '',
        ownerName: '', make: '', model: '', mfgDate: '', fuelType: 'Petrol',
        insuranceNo: '', insuranceDate: '', lastPucDate: '', pucDueOn: '', photo: null,clientId: '', clientName: ''
      });
    }
  };
const parseDateValue = (value) => {
  if (!value) return null;
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
  const validateForm = () => {
    const errors = {};
    const requiredFields = [
      { key: 'regNo',       val: formData.regNo,         name: "Vehicle Registration No.", max: 10 },
      { key: 'regDate',     val: formData.regDate,       name: "Date of Registration" },
      { key: 'regValidity', val: formData.regValidity,   name: "Registration Validity" },
      { key: 'chassisNo',   val: formData.chassisNo,     name: "Chassis Number", max: 17 },
      { key: 'engineNo',    val: formData.engineNo,      name: "Engine Number", max: 20 },
      { key: 'ownerName',   val: formData.ownerName,     name: "Owner Name", max: 20 },
      { key: 'make',        val: formData.make,          name: "Vehicle Make", max: 16 },
      { key: 'model',       val: formData.model,         name: "Vehicle Model", max: 16 },
      { key: 'mfgDate',     val: formData.mfgDate,       name: "Month and Year of Manufacturing" },
      { key: 'fuelType',    val: formData.fuelType,      name: "Fuel Type" },
      { key: 'insuranceNo', val: formData.insuranceNo,   name: "Vehicle Insurance Number", max: 20 },
      { key: 'insuranceDate', val: formData.insuranceDate, name: "Insurance Validity" },
      { key: 'lastPucDate', val: formData.lastPucDate,   name: "Last PUC Date" },
      { key: 'pucDueOn',    val: formData.pucDueOn,      name: "PUC Due On" }
    ];
    for (let field of requiredFields) {
      if (!field.val || field.val === "") {
        errors[field.key] = `Please fill in the "${field.name}" field.`;
        setFormErrors(errors);
        focusField(field.key);
        showNotification(errors[field.key], 'error', 'modal');
        return false;
      }
      if (field.max && field.val.length > field.max) {
        errors[field.key] = `"${field.name}" cannot exceed ${field.max} characters.`;
        setFormErrors(errors);
        focusField(field.key);
        showNotification(errors[field.key], 'error', 'modal');
        return false;
      }
    }

    if (!isValidVehicleRegNo(formData.regNo)) {
      errors.regNo = 'Vehicle Registration No. must be a valid registration like TS12EF6397 or MH12AB1234.';
      setFormErrors(errors);
      focusField('regNo');
      showNotification(errors.regNo, 'error', 'modal');
      return false;
    }

    if (!isValidChassisNo(formData.chassisNo)) {
      errors.chassisNo = 'Chassis Number must be exactly 17 alphanumeric characters.';
      setFormErrors(errors);
      focusField('chassisNo');
      showNotification(errors.chassisNo, 'error', 'modal');
      return false;
    }

    const registrationDate = parseDateValue(formData.regDate);
    const registrationValidity = parseDateValue(formData.regValidity);
    const manufacturingDate = parseDateValue(formData.mfgDate);
    const insuranceDate = parseDateValue(formData.insuranceDate);
    const lastPucDate = parseDateValue(formData.lastPucDate);
    const pucDueDate = parseDateValue(formData.pucDueOn);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (!registrationDate || !registrationValidity || !manufacturingDate || !insuranceDate || !lastPucDate || !pucDueDate) {
      errors.regDate = 'Please provide valid dates for all date fields.';
      setFormErrors(errors);
      focusField('regDate');
      showNotification(errors.regDate, 'error', 'modal');
      return false;
    }

    if (registrationDate > today) {
      errors.regDate = 'Date of Registration cannot be in the future.';
      setFormErrors(errors);
      focusField('regDate');
      showNotification(errors.regDate, 'error', 'modal');
      return false;
    }

    if (registrationValidity < registrationDate) {
      errors.regValidity = 'Registration Validity must be on or after the Date of Registration.';
      setFormErrors(errors);
      focusField('regValidity');
      showNotification(errors.regValidity, 'error', 'modal');
      return false;
    }

    if (manufacturingDate > registrationDate) {
      errors.mfgDate = 'Manufacturing Date cannot be later than the Date of Registration.';
      setFormErrors(errors);
      focusField('mfgDate');
      showNotification(errors.mfgDate, 'error', 'modal');
      return false;
    }

    if (insuranceDate < manufacturingDate) {
      errors.insuranceDate = 'Insurance Validity must be on or after the Manufacturing Date.';
      setFormErrors(errors);
      focusField('insuranceDate');
      showNotification(errors.insuranceDate, 'error', 'modal');
      return false;
    }

    if (lastPucDate > pucDueDate) {
      errors.lastPucDate = 'Last PUC Date cannot be later than the PUC Due Date.';
      setFormErrors(errors);
      focusField('lastPucDate');
      showNotification(errors.lastPucDate, 'error', 'modal');
      return false;
    }

    setFormErrors({});
    return true;
  };


  const closeModal = () => setModalMode(null);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    let nextValue = value;
    if (name === 'regNo') nextValue = normalizeVehicleRegNo(value);
    if (name === 'chassisNo') nextValue = normalizeChassisNo(value);
    if (name === 'engineNo' || name === 'insuranceNo') nextValue = normalizeAlphaNumericUpper(value, 20);
    setFormData(prev => ({ ...prev, [name]: nextValue }));
    clearFieldError(name);
  };
  const styles = {
 container: { 
  padding: isMobile ? '18px' : '30px', 
  backgroundColor: '#f8fafc', 
  height: '100%',
  overflowY: 'auto',
  fontFamily: "'Inter', sans-serif" 
},
    header: { display: 'flex', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '30px' },
    title: { color: '#1F3A5F', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '12px', fontSize: isMobile ? '22px' : '28px' },
    headerActions: { display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: isMobile ? 'flex-start' : 'flex-end', alignItems: 'center' },
    searchWrapper: { marginBottom: '25px', display: 'flex', justifyContent: 'flex-start' },
    filterBar: { display: 'flex', gap: '15px', alignItems: 'center', flexWrap: 'wrap' },
    dateFilterGroup: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
    filterLabel: { fontSize: '13px', fontWeight: '700', color: '#64748b' },
    dateInput: { width: '160px', height: '44px', padding: '0 15px', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '14px', outline: 'none', boxSizing: 'border-box', color: '#334155' },
    searchBarContainer: { position: 'relative', width: '100%', maxWidth: isMobile ? '100%' : '450px', display: 'flex', alignItems: 'center' },
    searchInput: {
      width: '100%', padding: '14px 50px 14px 25px', fontSize: '14px', fontWeight: '500',
      color: '#64748b', backgroundColor: '#f1f5f9', border: 'none', borderRadius: '50px',
      outline: 'none', letterSpacing: '0.5px',
      boxShadow: 'inset 2px 2px 5px #e2e8f0, inset -3px -3px 7px #ffffff, 2px 2px 10px rgba(0,0,0,0.05)',
      transition: 'all 0.3s ease'
    },
    searchIcon: { position: 'absolute', right: '22px', color: '#94a3b8' },
     btnExport: { backgroundColor: '#1F3A5F', color: '#fff', padding: '10px 24px', borderRadius: '10px', fontWeight: '600', border: 'none', cursor: 'pointer' },
  btnAdd: { 
    backgroundColor: '#1F3A5F', color: '#fff', padding: '10px 24px', borderRadius: '10px', 
    fontWeight: '600', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' 
  },
  tableWrapper: { 
    flex: 1, backgroundColor: '#fff', borderRadius: '20px', 
    boxShadow: '0 4px 15px rgba(0,0,0,0.03)', overflowY: 'auto',
    scrollbarWidth: 'thin' 
  },
   tableCard: { 
  backgroundColor: '#fff', 
  borderRadius: '20px', 
  boxShadow: '0 4px 15px rgba(0,0,0,0.05)', 
  overflowX: 'auto',
  overflowY: 'hidden',
  marginBottom: '40px' 
},
    th: { padding: '18px 20px', backgroundColor: '#1F3A5F', color: '#ffffff', fontWeight: '700', fontSize: '14px', textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.5px' },
    td: { padding: '18px 20px', fontSize: '15px', color: '#1e293b', borderBottom: '1px solid #f1f5f9' },
btnSave: {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
  minWidth: isMobile ? 'auto' : '160px',
  backgroundColor: '#1F3A5F',
  color: '#fff',
  padding: '12px 24px',
  border: 'none',
  borderRadius: '14px',
  fontWeight: '600',
  cursor: 'pointer',
  transition: 'transform 0.2s',
  height: '44px',
  boxSizing: 'border-box'
},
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
    notificationOverlay: {
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.65)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 1600,
      padding: '24px'
    },
    notificationBox: {
      width: '100%',
      maxWidth: '460px',
      backgroundColor: '#fff',
      borderRadius: '24px',
      boxShadow: '0 30px 65px rgba(15, 23, 42, 0.18)',
      overflow: 'hidden',
      border: '1px solid rgba(15, 23, 42, 0.08)'
    },
    notificationHeader: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '20px 24px',
      borderBottom: '1px solid #e5e7eb'
    },
    notificationTitle: { fontSize: '16px', fontWeight: '800', color: '#111827' },
    notificationClose: { border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280' },
    notificationBody: { padding: '20px 24px', fontSize: '14px', color: '#334155', lineHeight: 1.7 },
    notificationFooter: { padding: '0 24px 24px', display: 'flex', justifyContent: 'flex-end', gap: '12px' },
    btnPrimary: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '12px 24px',
      borderRadius: '14px',
      backgroundColor: '#1F3A5F',
      color: '#fff',
      border: 'none',
      cursor: 'pointer',
      fontWeight: '700',
      minWidth: '100px'
    },
    btnWhite: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '12px 24px',
      borderRadius: '14px',
      backgroundColor: '#fff',
      color: '#475569',
      border: '1px solid #e2e8f0',
      cursor: 'pointer',
      fontWeight: '700',
      minWidth: isMobile ? 'auto' : '160px',
      height: '44px',
      boxSizing: 'border-box',
      gap: '8px'
    },
    overlay: { position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(31, 58, 95, 0.4)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
    modal: { backgroundColor: '#fff', width: '95%', maxWidth: '850px', maxHeight: '90vh', borderRadius: isMobile ? '18px' : '30px', padding: isMobile ? '22px' : '40px', overflowY: 'auto', position: 'relative', boxShadow: '0 20px 50px rgba(0,0,0,0.2)' },
    modalOverlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
    modalContent: { backgroundColor: '#fff', borderRadius: '16px', width: '100%', maxWidth: '850px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)' },
    modalHeader: { padding: '20px 30px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
    modalBody: { padding: '30px', overflowY: 'auto', flex: 1 },
    modalFooter: { padding: '20px 30px', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' },
    formGrid: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '25px' },
    uploadArea: { gridColumn: isMobile ? 'auto' : 'span 2', border: '2px dashed #e2e8f0', borderRadius: '16px', padding: isMobile ? '20px' : '30px', textAlign: 'center', cursor: 'pointer', backgroundColor: '#f8fafc' },
    assignBadge: { padding: '4px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '700', backgroundColor: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0' },
  };

  return (
    <div style={styles.container}>
    <style>{`
      tr:hover td { background-color: #f0f4ff !important; transition: 0.2s; }
    `}</style>

      {notification && notification.mode === 'toast' && (
        <div style={styles.toastWrap}>
          <div
            style={{
              ...styles.toast,
              ...(notification.type === 'success'
                ? styles.toastSuccess
                : notification.type === 'info'
                  ? styles.toastInfo
                  : styles.toastError)
            }}
          >
            {notification.message}
          </div>
        </div>
      )}

      {notification && notification.mode === 'modal' && (
        <div style={styles.notificationOverlay} onClick={closeNotification}>
          <div style={styles.notificationBox} onClick={(e) => e.stopPropagation()}>
            <div style={styles.notificationHeader}>
              <span style={styles.notificationTitle}>
                {notification.type === 'success' ? 'Success' : notification.type === 'info' ? 'Info' : 'Alert'}
              </span>
              <button onClick={closeNotification} style={styles.notificationClose}>
                <X size={18} />
              </button>
            </div>
            <div style={styles.notificationBody}>{notification.message}</div>
            <div style={styles.notificationFooter}>
              <button style={styles.btnPrimary} onClick={closeNotification}>OK</button>
            </div>
          </div>
        </div>
      )}

      {deleteTargetId && (
        <div style={styles.notificationOverlay} onClick={cancelDelete}>
          <div style={styles.notificationBox} onClick={(e) => e.stopPropagation()}>
            <div style={styles.notificationHeader}>
              <span style={styles.notificationTitle}>Confirm Delete</span>
              <button onClick={cancelDelete} style={styles.notificationClose}>
                <X size={18} />
              </button>
            </div>
            <div style={styles.notificationBody}>
              Are you sure you want to delete this vehicle record? This action cannot be undone.
            </div>
            <div style={styles.notificationFooter}>
              <button style={styles.btnWhite} onClick={cancelDelete}>Cancel</button>
              <button style={{ ...styles.btnPrimary, backgroundColor: '#dc2626' }} onClick={confirmDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={styles.header}>
  <div>
    <h1
      style={{
        color: '#1F3A5F',
        fontWeight: '800',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        fontSize: isMobile ? '22px' : '28px',
        margin: 0
      }}
    >
      <Truck size={32} /> Vehicle Management
    </h1>

    <p
      style={{
        marginTop: '6px',
        marginLeft: '44px',
        fontSize: '14px',
        color: '#64748b',
        fontWeight: '700'
      }}
    >
      Register tracking devices, input service parameters, and export fleet listings
    </p>
  </div>
         <div style={styles.headerActions}>
      {String(userData?.role).toLowerCase() !== 'superadmin' && (
        <>
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <button
            style={styles.btnWhite}
            onClick={() => importInputRef.current?.click()}
          >
            <Upload size={18} /> Import Excel
          </button>
        </>
      )}
      
      {String(userData?.role).toLowerCase() !== 'superadmin' && (
        <button 
          style={styles.btnSave} 
          onClick={exportVehicleReport}
        >
          Export Report
        </button>
      )}

      {String(userData?.role).toLowerCase() !== 'superadmin' && (
        <button
          style={styles.btnSave}
          onClick={() => openModal('add')}
          onMouseOver={e => e.currentTarget.style.transform = 'scale(1.03)'}
          onMouseOut={e => e.currentTarget.style.transform = 'scale(1)'}
        >
          <Plus size={20} /> Add New Vehicle
        </button>
      )}

    </div>
      </div>

      {/* <div style={styles.searchWrapper}>
        <div style={styles.searchBarContainer}>
          <input
            style={styles.searchInput}
            placeholder="SEARCH VEHICLES..."
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
          />
          <Search size={22} style={styles.searchIcon} />
        </div>
      </div> */}
<div style={{ ...styles.searchWrapper, ...styles.filterBar }}>
  
  {/* Search Bar */}
  <div style={styles.searchBarContainer}>
    <input
      style={styles.searchInput}
      placeholder="SEARCH VEHICLES..."
      value={globalSearch}
      onChange={(e) => setGlobalSearch(e.target.value)}
    />
    <Search size={22} style={styles.searchIcon} />
  </div>

  {/* Date Filters */}
  <div style={styles.dateFilterGroup}>
    <span style={styles.filterLabel}>FROM:</span>
    <input 
      type="date" 
      style={styles.dateInput} 
      value={fromDate} 
      onChange={e => setFromDate(e.target.value)}
    />
    <span style={styles.filterLabel}>TO:</span>
    <input 
      type="date" 
      style={styles.dateInput} 
      value={toDate} 
      onChange={e => setToDate(e.target.value)}
    />
  </div>

  {/* Export Button */}
  {/* <button 
    style={{ ...styles.btnSave, marginLeft: 'auto', height: '38px' }} 
    onClick={exportVehicleReport}
  >
    Export Vehicle Report
  </button> */}
</div>
      <div style={styles.tableCard}>
          <table style={{ width: '100%', minWidth: isMobile ? '820px' : '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={styles.th}>Reg No.</th>
                <th style={styles.th}>Owner Name</th>
                <th style={styles.th}>Fuel Type</th>
                <th style={styles.th}>KM Travelled</th>
                {isAdmin && <th style={styles.th}>Assigned To</th>}
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredVehicles.length > 0 ? filteredVehicles.map(v => (
                <tr key={v.id}>
                  <td style={styles.td}><b>{v.registration_no}</b></td>
                  <td style={styles.td}>{v.owner_name}</td>
                  <td style={styles.td}>
                    <span style={{ padding: '4px 12px', borderRadius: '20px', backgroundColor: '#eef2ff', color: '#4f46e5', fontSize: '11px', fontWeight: '700' }}>
                      {v.fuel_type}
                    </span>
                  </td>
                  <td style={styles.td}>{Number(v.km_travelled || 0).toFixed(2)} km</td>
                  {isAdmin && (
                    <td style={styles.td}>
                      <span style={{ padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: '700', backgroundColor: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0' }}>
{v.assigned_to_name?.trim() || getClientName(v.client_id)}
                      </span>
                    </td>
                  )}
                  <td style={styles.td}>
                    <div style={{ display: 'flex', gap: '20px' }}>
                      <Eye size={18} color="#6366f1" cursor="pointer" onClick={() => openModal('view', v)} />
                      {String(userData?.role).toLowerCase() !== 'superadmin' && (
                        <Pencil size={18} color="#3b82f6" cursor="pointer" onClick={() => openModal('edit', v)} />
                      )}
                      {String(userData?.role).toLowerCase() !== 'superadmin' && (
                        <Trash2 size={18} color="#ef4444" cursor="pointer" onClick={() => handleDelete(v.id)} />
                      )}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} style={{ padding: '60px', textAlign: 'center', color: '#94a3b8' }}>
                    No vehicles found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>


      {modalMode && (
        <div style={styles.overlay}>
          <div style={styles.modal}>
            <X
              style={{ position: 'absolute', right: '35px', top: '35px', cursor: 'pointer', color: '#94a3b8' }}
              onClick={closeModal}
            />
            <h2 style={{ fontSize: '26px', fontWeight: '800', color: '#1F3A5F', marginBottom: '35px', borderLeft: '5px solid #1F3A5F', paddingLeft: '15px' }}>
              {modalMode === 'view' ? 'Vehicle Information' : modalMode === 'add' ? 'Register New Vehicle' : 'Modify Vehicle Details'}
            </h2>
            <form onSubmit={handleSave}>
              <div style={styles.formGrid}>
                <UnifiedInput fieldId="regNo" error={formErrors.regNo} label="Vehicle Reg No." name="regNo" value={formData.regNo} mode={modalMode} onChange={handleInputChange} max="10" />
                <UnifiedInput fieldId="regDate" error={formErrors.regDate} label="Date of Registration" name="regDate" type="date" value={formData.regDate} mode={modalMode} onChange={handleInputChange} />
                <UnifiedInput fieldId="regValidity" error={formErrors.regValidity} label="Registration Validity" name="regValidity" type="date" value={formData.regValidity} mode={modalMode} onChange={handleInputChange} />
                <UnifiedInput fieldId="chassisNo" error={formErrors.chassisNo} label="Chassis Number" name="chassisNo" value={formData.chassisNo} mode={modalMode} onChange={handleInputChange} max="17" />
                <UnifiedInput fieldId="engineNo" error={formErrors.engineNo} label="Engine Number" name="engineNo" value={formData.engineNo} mode={modalMode} onChange={handleInputChange} max="20" />
                <UnifiedInput fieldId="ownerName" error={formErrors.ownerName} label="Owner Name" name="ownerName" value={formData.ownerName} mode={modalMode} onChange={handleInputChange} max="20" />
                <UnifiedInput fieldId="make" error={formErrors.make} label="Vehicle Make" name="make" value={formData.make} mode={modalMode} onChange={handleInputChange} max="16" />
                <UnifiedInput fieldId="model" error={formErrors.model} label="Vehicle Model" name="model" value={formData.model} mode={modalMode} onChange={handleInputChange} max="16" />
                <UnifiedInput fieldId="mfgDate" error={formErrors.mfgDate} label="Month & Year of Mfg" name="mfgDate" type="date" value={formData.mfgDate} mode={modalMode} onChange={handleInputChange} />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={labelStyle}>Fuel Type</label>
                  {modalMode === 'view' ? (
                    <div style={boxStyle}>{formData.fuelType}</div>
                  ) : (
                    <>
                      <select
                        id="fuelType"
                        name="fuelType"
                        value={formData.fuelType}
                        onChange={handleInputChange}
                        style={{ ...boxStyle, cursor: 'pointer', border: formErrors.fuelType ? '1px solid #ef4444' : '1px solid #e2e8f0' }}
                      >
                        <option value="">Select Fuel Type</option>
                        <option value="Petrol">Petrol</option>
                        <option value="Diesel">Diesel</option>
                        <option value="CNG">CNG</option>
                        <option value="Electric">Electric</option>
                      </select>
                      {formErrors.fuelType && <span style={{ color: '#b91c1c', fontSize: '12px', marginTop: '4px' }}>{formErrors.fuelType}</span>}
                    </>
                  )}
                </div>

                {isAdmin && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={labelStyle}>Assign To (Client) <span style={{ color: '#94a3b8', fontWeight: '500' }}>(optional)</span></label>
                    {modalMode === 'view' ? (
                      <div style={{ ...boxStyle, backgroundColor: '#f8fafc', color: '#1e293b', border: '1px solid #f1f5f9' }}>
{formData.clientName || getClientName(formData.clientId)}
                      </div>
                    ) : (
                      <>
                        <select
                          id="clientId"
                          name="clientId"
                          value={formData.clientId || ''}
                          onChange={handleInputChange}
                          style={{ ...boxStyle, cursor: 'pointer', border: formErrors.clientId ? '1px solid #ef4444' : '1px solid #e2e8f0' }}
                        >
                          <option value="">Not Assigned</option>
                          {clients.map(c => (
                            <option key={c.id} value={String(c.id)}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        {formErrors.clientId && <span style={{ color: '#b91c1c', fontSize: '12px', marginTop: '4px' }}>{formErrors.clientId}</span>}
                      </>
                    )}
                  </div>
                )}

                <UnifiedInput fieldId="insuranceNo" error={formErrors.insuranceNo} label="Vehicle Insurance No." name="insuranceNo" value={formData.insuranceNo} mode={modalMode} onChange={handleInputChange} max="20" />
                <UnifiedInput fieldId="insuranceDate" error={formErrors.insuranceDate} label="Insurance Validity" name="insuranceDate" type="date" value={formData.insuranceDate} mode={modalMode} onChange={handleInputChange} />
                <UnifiedInput fieldId="lastPucDate" error={formErrors.lastPucDate} label="Last PUC Date" name="lastPucDate" type="date" value={formData.lastPucDate} mode={modalMode} onChange={handleInputChange} />
                <UnifiedInput fieldId="pucDueOn" error={formErrors.pucDueOn} label="PUC Due On" name="pucDueOn" type="date" value={formData.pucDueOn} mode={modalMode} onChange={handleInputChange} />

                <div style={styles.uploadArea}>
                  {modalMode === 'view' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      {formData.photo ? (
                        <img
                          src={formData.photo}
                          alt="Vehicle"
                          style={{ height: '150px', borderRadius: '12px', cursor: 'pointer' }}
                          onClick={() => setFullScreenImage(formData.photo)}
                        />
                      ) : (
                        <>
                          <Camera color="#cbd5e1" size={40} />
                          <span style={{ color: '#94a3b8' }}>No Photo</span>
                        </>
                      )}
                    </div>
                  ) : (
                    <>
                      <input type="file" id="photo-up" hidden onChange={handlePhotoUpload} accept="image/*" />
                      <label htmlFor="photo-up" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                        {formData.photo ? (
                          <img
                            src={formData.photo}
                            alt="Preview"
                            style={{ height: '100px', borderRadius: '12px', cursor: 'pointer' }}
                            onClick={() => setFullScreenImage(formData.photo)}
                          />
                        ) : (
                          <>
                            <Camera color="#1F3A5F" size={35} />
                            <span style={{ color: '#1F3A5F', fontWeight: '600' }}>Upload Vehicle Photo</span>
                          </>
                        )}
                      </label>
                    </>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '15px', marginTop: '40px' }}>
                {modalMode !== 'view' && (
                  <button type="submit" disabled={loading} style={styles.btnSave}>
                    {loading ? 'Saving...' : 'Submit'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {fullScreenImage && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(0,0,0,0.85)',
            zIndex: 2000,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '20px'
          }}
          onClick={() => setFullScreenImage(null)}
        >
          <div style={{ position: 'absolute', top: '20px', right: '20px', cursor: 'pointer', color: '#fff', fontSize: '24px', fontWeight: '700' }}>×</div>
          <img
            src={fullScreenImage}
            alt="Vehicle Full Screen"
            style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: '16px', boxShadow: '0 20px 60px rgba(0,0,0,0.35)' }}
          />
        </div>
      )}
    </div>
  );
};

const labelStyle = {
  fontSize: '13px', color: '#64748b', fontWeight: '700', textTransform: 'uppercase'
};

const boxStyle = {
  width: '100%', height: '48px', padding: '0 15px', borderRadius: '12px',
  border: '1px solid #e2e8f0', backgroundColor: '#fff', fontSize: '14px', outline: 'none', boxSizing: 'border-box',
  display: 'flex', alignItems: 'center', fontFamily: "'Inter', sans-serif", fontWeight: '500', color: '#334155'
};
   
const UnifiedInput = ({ label, name, value, mode, type = "text", onChange, max, error, fieldId }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
    <label style={{ fontSize: '13px', color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>{label}</label>
    {mode === 'view' ? (
      <div style={{ ...boxStyle, backgroundColor: '#f8fafc', color: '#1e293b', border: '1px solid #f1f5f9' }}>
        {value ? String(value).slice(0, 10) : 'Not Provided'}
      </div>
    ) : (
      <>
        <input
          id={fieldId}
          type={type} name={name} value={value} onChange={onChange} maxLength={max}
          style={{ ...boxStyle, border: error ? '1px solid #ef4444' : boxStyle.border }}
          onFocus={(e) => e.target.style.borderColor = '#1F3A5F'}
          onBlur={(e) => e.target.style.borderColor = error ? '#ef4444' : '#e2e8f0'}
        />
        {error && <span style={{ color: '#b91c1c', fontSize: '12px', marginTop: '4px' }}>{error}</span>}
      </>
    )}
  </div>
);

export default VehicleManagement;
