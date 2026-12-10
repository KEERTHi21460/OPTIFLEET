import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import {
  Plus, Pencil, Trash2, X, Camera, User, Eye, Search, Upload,
  Calendar, CreditCard, Fingerprint, Phone, Users, UserCheck, UserX
} from 'lucide-react';
import useViewport from './useViewport';
import { getLocalPhoneLength, getPhoneValidationMessage, isValidLocalPhoneNumber, limitPhoneDigits } from './utils/phoneNumberRules';

const toImgSrc = (b64) => {
  if (!b64) return null;
  if (b64.startsWith('data:')) return b64;
  return `data:image/jpeg;base64,${b64}`;
};
const BASE = process.env.REACT_APP_API_BASE_URL;
const API_URL = `${BASE}/api/drivers`;
const CLIENTS_URL = `${BASE}/api/users/clients`;
const USERS_URL = `${BASE}/api/users`;
const MANAGEMENT_FONT = "'Inter', sans-serif";

const normalizeDriverName = (value) =>
  String(value || '').replace(/[^a-zA-Z .'-]/g, '').replace(/\s+/g, ' ').slice(0, 50);

const normalizeLicenseNo = (value) =>
  String(value || '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 16);

const normalizeAadhaarNumber = (value) =>
  String(value || '').replace(/\D/g, '').slice(0, 12);

const isValidDriverName = (value) =>
  /^[A-Za-z][A-Za-z .'-]{1,49}$/.test(String(value || '').trim());

const isValidLicenseNo = (value) => {
  const normalized = normalizeLicenseNo(value);
  return /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{8,16}$/.test(normalized);
};

const isValidAadhaarNumber = (value) =>
  /^[2-9]\d{11}$/.test(normalizeAadhaarNumber(value));

const formatAadhaarDisplay = (value) => {
  if (!value) return 'N/A';
  const str = String(value).trim();
  if (!str) return 'N/A';
  if (/^X+\d{4}$/i.test(str)) return str.toUpperCase();
  const digits = normalizeAadhaarNumber(str);
  if (digits.length >= 4) return `XXXXXXXX${digits.slice(-4)}`;
  return 'XXXXXXXX';
};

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

const getFirstValue = (record, keys, fallback = '') => {
  for (const key of keys) {
    const value = record?.[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return fallback;
};

const getReportNumber = (record, keys) => {
  const value = getFirstValue(record, keys, 0);
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

// --- Country dial codes -----------------------------------------------
const COUNTRY_CODES = [
  { iso: 'AF', name: 'Afghanistan', dial: '+93' },
  { iso: 'AU', name: 'Australia', dial: '+61' },
  { iso: 'AT', name: 'Austria', dial: '+43' },
  { iso: 'BD', name: 'Bangladesh', dial: '+880' },
  { iso: 'BE', name: 'Belgium', dial: '+32' },
  { iso: 'BR', name: 'Brazil', dial: '+55' },
  { iso: 'CA', name: 'Canada', dial: '+1' },
  { iso: 'CN', name: 'China', dial: '+86' },
  { iso: 'EG', name: 'Egypt', dial: '+20' },
  { iso: 'FR', name: 'France', dial: '+33' },
  { iso: 'DE', name: 'Germany', dial: '+49' },
  { iso: 'HK', name: 'Hong Kong', dial: '+852' },
  { iso: 'IN', name: 'India', dial: '+91' },
  { iso: 'ID', name: 'Indonesia', dial: '+62' },
  { iso: 'IE', name: 'Ireland', dial: '+353' },
  { iso: 'IL', name: 'Israel', dial: '+972' },
  { iso: 'IT', name: 'Italy', dial: '+39' },
  { iso: 'JP', name: 'Japan', dial: '+81' },
  { iso: 'KE', name: 'Kenya', dial: '+254' },
  { iso: 'KW', name: 'Kuwait', dial: '+965' },
  { iso: 'MY', name: 'Malaysia', dial: '+60' },
  { iso: 'MX', name: 'Mexico', dial: '+52' },
  { iso: 'NL', name: 'Netherlands', dial: '+31' },
  { iso: 'NZ', name: 'New Zealand', dial: '+64' },
  { iso: 'NG', name: 'Nigeria', dial: '+234' },
  { iso: 'NO', name: 'Norway', dial: '+47' },
  { iso: 'OM', name: 'Oman', dial: '+968' },
  { iso: 'PK', name: 'Pakistan', dial: '+92' },
  { iso: 'PH', name: 'Philippines', dial: '+63' },
  { iso: 'PL', name: 'Poland', dial: '+48' },
  { iso: 'PT', name: 'Portugal', dial: '+351' },
  { iso: 'QA', name: 'Qatar', dial: '+974' },
  { iso: 'RU', name: 'Russia', dial: '+7' },
  { iso: 'SA', name: 'Saudi Arabia', dial: '+966' },
  { iso: 'SG', name: 'Singapore', dial: '+65' },
  { iso: 'ZA', name: 'South Africa', dial: '+27' },
  { iso: 'KR', name: 'South Korea', dial: '+82' },
  { iso: 'ES', name: 'Spain', dial: '+34' },
  { iso: 'LK', name: 'Sri Lanka', dial: '+94' },
  { iso: 'SE', name: 'Sweden', dial: '+46' },
  { iso: 'CH', name: 'Switzerland', dial: '+41' },
  { iso: 'TH', name: 'Thailand', dial: '+66' },
  { iso: 'TR', name: 'Turkey', dial: '+90' },
  { iso: 'AE', name: 'United Arab Emirates', dial: '+971' },
  { iso: 'GB', name: 'United Kingdom', dial: '+44' },
  { iso: 'US', name: 'United States', dial: '+1' },
  { iso: 'VN', name: 'Vietnam', dial: '+84' },
];

const isoToFlag = (iso) =>
  iso.toUpperCase().replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt()));

const SORTED_CODES = [...COUNTRY_CODES].sort((a, b) => b.dial.length - a.dial.length);

const splitPhoneNumber = (value) => {
  if (!value) return { dialCode: '+91', number: '' };
  const trimmed = String(value).trim();
  if (!trimmed.startsWith('+')) {
    return { dialCode: '+91', number: trimmed.replace(/\D/g, '') };
  }
  const match = SORTED_CODES.find((c) => trimmed.startsWith(c.dial));
  if (match) {
    return { dialCode: match.dial, number: trimmed.slice(match.dial.length).replace(/\D/g, '') };
  }
  return { dialCode: '+91', number: trimmed.replace(/\D/g, '') };
};

const formatPhoneDisplay = (value) => {
  if (!value) return 'N/A';
  const { dialCode, number } = splitPhoneNumber(value);
  return number ? `${dialCode} ${number}` : value;
};

const getStatusBadgeStyle = (status) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  padding: '4px 12px',
  borderRadius: '999px',
  fontSize: '11px',
  fontWeight: '800',
  fontFamily: MANAGEMENT_FONT,
  textTransform: 'uppercase',
  letterSpacing: '0.3px',
  border: `1px solid ${status ? '#22c55e' : '#ef4444'}`,
  color: status ? '#15803d' : '#b91c1c',
  backgroundColor: status ? '#f0fdf4' : '#fef2f2',
});

const assignmentBadgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '4px 12px',
  borderRadius: '20px',
  fontSize: '11px',
  fontWeight: '700',
  fontFamily: MANAGEMENT_FONT,
  backgroundColor: '#f0fdf4',
  color: '#16a34a',
  border: '1px solid #bbf7d0',
};

// --- Static, viewport-independent style fragments shared by sub-components ---
const fieldGroupStyle = { display: 'flex', flexDirection: 'column', gap: '5px' };
const fieldLabelStyle = { fontSize: '12px', fontWeight: '600', color: '#64748b', fontFamily: MANAGEMENT_FONT };
const inputWrapStyle = { position: 'relative', display: 'flex', alignItems: 'center' };
const inputIconStyle = { position: 'absolute', left: '10px', pointerEvents: 'none', color: '#94a3b8', display: 'flex', alignItems: 'center' };
const inputStyledStyle = {
  width: '100%', height: '38px', padding: '0 10px 0 34px',
  borderRadius: '8px', border: '1px solid #e2e8f0',
  fontSize: '13px', fontFamily: MANAGEMENT_FONT,
  fontWeight: '500', color: '#334155',
  backgroundColor: '#fff', boxSizing: 'border-box', outline: 'none',
};
const selectStyledStyle = {
  width: '100%', height: '38px', padding: '0 10px',
  borderRadius: '8px', border: '1px solid #e2e8f0',
  fontSize: '13px', fontFamily: MANAGEMENT_FONT,
  fontWeight: '500', color: '#334155',
  backgroundColor: '#fff', boxSizing: 'border-box', outline: 'none', cursor: 'pointer',
};

const statusBtnStyle = (active, isActiveOption) => ({
  flex: 1, height: '38px', borderRadius: '8px',
  border: active ? `1.5px solid ${isActiveOption ? '#22c55e' : '#ef4444'}` : '1px solid #e2e8f0',
  backgroundColor: active ? (isActiveOption ? '#f0fdf4' : '#fef2f2') : '#f8fafc',
  color: active ? (isActiveOption ? '#15803d' : '#b91c1c') : '#94a3b8',
  fontFamily: MANAGEMENT_FONT,
  fontSize: '13px', fontWeight: active ? '700' : '500',
  cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px',
  transition: 'all 0.15s',
});

const DriverManagement = ({ userData }) => {
  const { isMobile, isTablet } = useViewport();
  const [drivers, setDrivers] = useState([]);
  const [clients, setClients] = useState([]);
  const [modalMode, setModalMode] = useState(null);
  const [formData, setFormData] = useState({});
  const [loading, setLoading] = useState(false);
  const [fullScreenImage, setFullScreenImage] = useState(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [notification, setNotification] = useState(null);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const importInputRef = useRef(null);
  const [dialCode, setDialCode] = useState('+91');
  const [dialCodeOpen, setDialCodeOpen] = useState(false);
  const [dialCodeSearch, setDialCodeSearch] = useState('');
  const dialCodeRef = useRef(null);

  const userRole = String(userData?.role || '').toLowerCase();
  const isAdmin = userRole === 'admin';

  const getHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'x-client-id': userData?.client_id || 1,
      'x-role': (userData?.role || "admin").toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  };

  useEffect(() => {
    fetchDrivers();
    if (isAdmin) fetchClients();
  }, []);

  const fetchClients = async () => {
    try {
      const res = await axios.get(CLIENTS_URL, { headers: getHeaders() });
      if (Array.isArray(res.data)) {
        setClients(res.data);
      }
    } catch {
      try {
        const fallbackRes = await axios.get(USERS_URL, { headers: getHeaders() });
        if (Array.isArray(fallbackRes.data)) {
          const normalizedClients = fallbackRes.data
            .map(u => ({
              id: u.client_id || u.id,
              name: [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username || u.email || 'Unnamed User'
            }));
          setClients(normalizedClients);
        }
      } catch (err) {
        console.error("Failed to fetch clients:", err);
      }
    }
  };

  const getClientName = (clientId) => {
    if (!clientId) return 'Not Assigned';
    const client = clients.find(c => String(c.id) === String(clientId));
    return client ? client.name : `Client #${clientId}`;
  };

  useEffect(() => {
    if (!dialCodeOpen) return undefined;
    const handleClickOutside = (e) => {
      if (dialCodeRef.current && !dialCodeRef.current.contains(e.target)) {
        setDialCodeOpen(false);
        setDialCodeSearch('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [dialCodeOpen]);

  const filteredCountryCodes = useMemo(() => {
    const q = dialCodeSearch.trim().toLowerCase().replace('+', '');
    if (!q) return COUNTRY_CODES;
    return COUNTRY_CODES.filter((c) =>
      c.name.toLowerCase().includes(q) || c.dial.replace('+', '').includes(q)
    );
  }, [dialCodeSearch]);

  const selectDialCode = (dial) => {
    setDialCode(dial);
    setFormData((prev) => ({ ...prev, phoneNumber: limitPhoneDigits(prev.phoneNumber, dial) }));
    setDialCodeOpen(false);
    setDialCodeSearch('');
  };

  const selectedCountry = COUNTRY_CODES.find((c) => c.dial === dialCode);
  const phoneMaxLength = getLocalPhoneLength(dialCode);

  useEffect(() => {
    if (!notification) return undefined;
    const timeoutId = setTimeout(() => {
      setNotification(null);
    }, 3000);
    return () => clearTimeout(timeoutId);
  }, [notification]);

  const filteredDrivers = useMemo(() => {
    return drivers.filter(d => {
      const search = globalSearch.toLowerCase();

      const matchesSearch = (
        (d.driver_name || '').toLowerCase().includes(search) ||
        (d.license_no || '').toLowerCase().includes(search) ||
        (d.phone_number || '').toLowerCase().includes(search) ||
        (d.aadhaar_number || '').toLowerCase().includes(search)
      );

      const driverDate = d.updated_at ? d.updated_at.split('T')[0] : '';

      let matchesDate = true;
      if (fromDate && toDate) {
        matchesDate = driverDate >= fromDate && driverDate <= toDate;
      } else if (fromDate) {
        matchesDate = driverDate >= fromDate;
      } else if (toDate) {
        matchesDate = driverDate <= toDate;
      }

      return matchesSearch && matchesDate;
    });
  }, [drivers, globalSearch, fromDate, toDate]);

  const totalDrivers = drivers.length;
  const activeDrivers = drivers.filter(d => d.status).length;
  const inactiveDrivers = totalDrivers - activeDrivers;

  const fetchDrivers = async () => {
    try {
      //GET drivers//
      const res = await axios.get(API_URL, { headers: getHeaders() });
      setDrivers(res.data);
    } catch (err) {
      console.error("Fetch error:", err);
    }
  };

  
  const exportDriverReport = async () => {
    try {
      const headers = [
        'Driver ID',
        'Driver Name',
        'License Number',
        'License Expiry',
        'Phone Number',
        'Aadhaar Number',
        'Status',
        'Logout Time',
        'Active Hours',
        'Idle Time',
        'Driver Score',
        'Safety Score',
        'Efficiency Score',
      ];
      const rows = filteredDrivers.map((d) => [
        d.id || '',
        d.driver_name || '',
        d.license_no || '',
        formatReportDate(d.license_expiry),
        formatPhoneDisplay(d.phone_number),
        d.aadhaar_number || '',
        d.status ? 'ACTIVE' : 'INACTIVE',
        getFirstValue(d, ['logout_time', 'logoutTime', 'last_logout_at', 'lastLogoutAt']),
        getReportNumber(d, ['active_hours', 'activeHours']),
        getReportNumber(d, ['idle_time', 'idleTime', 'idle_hours', 'idleHours']),
        getReportNumber(d, ['driver_score', 'driverScore']),
        getReportNumber(d, ['safety_score', 'safetyScore']),
        getReportNumber(d, ['efficiency_score', 'efficiencyScore']),
      ]);
      const fileName = fromDate && toDate
        ? `driver_report_${fromDate}_to_${toDate}.csv`
        : 'driver_report.csv';
      const generatedAt = new Date().toLocaleString();
      downloadCsv(buildCsv(headers, rows, `# Driver Master Report - Generated: ${generatedAt}`), fileName);
    } catch (err) {
      console.error("Export failed:", err);
      showNotification('Export failed', 'error', 'modal');
    }
  };

  const showNotification = (message, type = 'error', mode = 'modal') => {
    setNotification({ message, type, mode });
  };

  const closeNotification = () => setNotification(null);
  const closeDeleteModal = () => setDeleteTargetId(null);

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
      fetchDrivers();
      const imported = res.data?.importedCount || 0;
      const failed = res.data?.errorCount || 0;
      const firstError = res.data?.errors?.[0]?.message;
      if (imported === 0 && failed === 0) {
        showNotification('No driver rows were imported. Please check that the file contains driver data below the header row.', 'error', 'modal');
        return;
      }
      showNotification(
        `Imported ${imported} driver(s).${failed ? ` ${failed} failed${firstError ? `: ${firstError}` : '.'}` : ''}`,
        failed ? 'error' : 'success',
        failed ? 'modal' : 'toast'
      );
    } catch (err) {
      showNotification(err.response?.data?.message || err.response?.data?.error || 'Import failed', 'error', 'modal');
    }
  };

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

  const handlePhotoUpload = async (e, fieldName) => {
    const file = e.target.files[0];
    if (file) {
      const compressed = await compressImage(file);
      setFormData(prev => ({ ...prev, [fieldName]: compressed }));
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === 'phoneNumber') {
      setFormData({ ...formData, phoneNumber: limitPhoneDigits(value, dialCode) });
      return;
    }
    if (name === 'driverName') {
      setFormData({ ...formData, driverName: normalizeDriverName(value) });
      return;
    }
    if (name === 'licenseNo') {
      setFormData({ ...formData, licenseNo: normalizeLicenseNo(value) });
      return;
    }
    if (name === 'aadhaarNumber') {
      setFormData({ ...formData, aadhaarNumber: normalizeAadhaarNumber(value), aadhaarMasked: false });
      return;
    }
    setFormData({ ...formData, [name]: value });
  };

  const parseDateValue = (value) => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  const formatDateDisplay = (value) => {
    if (!value) return '—';

    const trimmed = String(value).trim();
    if (!trimmed) return '—';

    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      const [year, month, day] = trimmed.split('T')[0].split('-');
      return `${day}/${month}/${year}`;
    }

    if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
      const [part1, part2, year] = trimmed.split('/');
      const day = parseInt(part1, 10) > 12 ? part1 : part2;
      const month = parseInt(part1, 10) > 12 ? part2 : part1;
      return `${day}/${month}/${year}`;
    }

    const parsedDate = new Date(trimmed);
    if (!Number.isNaN(parsedDate.getTime())) {
      const day = String(parsedDate.getDate()).padStart(2, '0');
      const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
      const year = parsedDate.getFullYear();
      return `${day}/${month}/${year}`;
    }

    return trimmed;
  };

  // Convert MM/DD/YYYY (stored format) → YYYY-MM-DD (date input format)
  const toDateInputValue = (value) => {
    if (!value) return '';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
      const [part1, part2, y] = value.split('/');
      const p1 = parseInt(part1, 10);
      if (p1 > 12) {
        // Format is DD/MM/YYYY
        return `${y}-${part2}-${part1}`;
      } else {
        // Format is MM/DD/YYYY
        return `${y}-${part1}-${part2}`;
      }
    }
    return value; // already YYYY-MM-DD or unknown, pass through
  };

  const handleSave = async (e) => {
    e.preventDefault();

    const normalizedDriverName = normalizeDriverName(formData.driverName).trim();
    const normalizedLicenseNo = normalizeLicenseNo(formData.licenseNo);
    const normalizedAadhaarNumber = normalizeAadhaarNumber(formData.aadhaarNumber);
    const aadhaarWasEntered = String(formData.aadhaarNumber || '').trim() !== '';
    const licenseExpiryDate = parseDateValue(formData.licenseExpiry);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (!normalizedDriverName) {
      showNotification('Driver name is required.', 'error', 'modal');
      return;
    }

    if (!isValidDriverName(normalizedDriverName)) {
      showNotification('Driver name must be 2-50 letters and can include spaces, dot, apostrophe, or hyphen.', 'error', 'modal');
      return;
    }

    if (!licenseExpiryDate) {
      showNotification('Please provide a valid License Expiry date.', 'error', 'modal');
      return;
    }

    if (licenseExpiryDate < today) {
      showNotification('License Expiry cannot be in the past. Please select a current or future date.', 'error', 'modal');
      return;
    }

    // Password (Date of Birth) validation
    if (!formData.password) {
      showNotification('Date of Birth is required.', 'error', 'modal');
      return;
    }

    const passwordDate = parseDateValue(formData.password);
    if (!passwordDate) {
      showNotification('Please provide a valid Date of Birth.', 'error', 'modal');
      return;
    }

    if (passwordDate >= today) {
      showNotification('Date of Birth must be in the past.', 'error', 'modal');
      return;
    }

    const minAgeDate = new Date(today);
    minAgeDate.setFullYear(minAgeDate.getFullYear() - 18);
    if (passwordDate > minAgeDate) {
      showNotification('Driver must be at least 18 years old.', 'error', 'modal');
      return;
    }

    if (!normalizedLicenseNo) {
      showNotification('License number is required.', 'error', 'modal');
      return;
    }

    if (!isValidLicenseNo(normalizedLicenseNo)) {
      showNotification('License number must be 8-16 alphanumeric characters and include both letters and numbers.', 'error', 'modal');
      return;
    }

    if (!formData.phoneNumber || formData.phoneNumber.trim() === '') {
      showNotification('Phone number is required.', 'error', 'modal');
      return;
    }

    if (!isValidLocalPhoneNumber(formData.phoneNumber, dialCode)) {
      showNotification(getPhoneValidationMessage(dialCode), 'error', 'modal');
      return;
    }

    if (modalMode === 'add' && !normalizedAadhaarNumber) {
      showNotification('Aadhaar number is required.', 'error', 'modal');
      return;
    }

    if ((modalMode === 'add' || aadhaarWasEntered) && !isValidAadhaarNumber(normalizedAadhaarNumber)) {
      showNotification('Aadhaar number must be exactly 12 digits and start with 2-9.', 'error', 'modal');
      return;
    }

    setLoading(true);

    const fullPhone = `${dialCode}${formData.phoneNumber.trim()}`;

    const payload = {
      ...formData,
      driverName: normalizedDriverName,
      licenseNo: normalizedLicenseNo,
      phoneNumber: fullPhone,
      ...(isAdmin && { clientId: formData.clientId || null })
    };
    delete payload.aadhaarDisplay;
    delete payload.aadhaarMasked;
    if (modalMode === 'add' || aadhaarWasEntered) {
      payload.aadhaarNumber = normalizedAadhaarNumber;
    } else {
      delete payload.aadhaarNumber;
    }

    try {
      if (modalMode === 'add') {
        await axios.post(`${API_URL}/create`, payload, { headers: getHeaders() });
      } else {
        await axios.put(`${API_URL}/${formData.id}`, payload, { headers: getHeaders() });
      }
      fetchDrivers();
      setModalMode(null);
      showNotification('Driver record saved successfully!', 'success', 'toast');
    } catch (err) {
      showNotification(err.response?.data?.message || "Error saving driver", 'error', 'modal');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = (id) => {
    setDeleteTargetId(id);
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      await axios.delete(`${API_URL}/${deleteTargetId}`, { headers: getHeaders() });
      fetchDrivers();
      setDeleteTargetId(null);
      showNotification('Driver deleted successfully.', 'success', 'toast');
    } catch (err) {
      showNotification(err.response?.data?.message || 'Delete failed', 'error', 'modal');
    }
  };

  const openModal = (mode, d = null) => {
    setModalMode(mode);
    setDialCodeOpen(false);
    setDialCodeSearch('');
    if (d) {
      const { dialCode: parsedDialCode, number } = splitPhoneNumber(d.phone_number);
      setDialCode(parsedDialCode);
      setFormData({
        id: d.id,
        driverName: normalizeDriverName(d.driver_name).trim(),
        licenseNo: normalizeLicenseNo(d.license_no),
        licenseExpiry: d.license_expiry?.split('T')[0],
        phoneNumber: number,
        aadhaarNumber: '',
        aadhaarDisplay: formatAadhaarDisplay(d.aadhaar_number),
        aadhaarMasked: Boolean(d.aadhaar_number),
        status: d.status,
        password: toDateInputValue(d.password),
        photoFront: toImgSrc(d.photo_front),
        photoLeft: toImgSrc(d.photo_left),
        photoRight: toImgSrc(d.photo_right),
        clientId: d.client_id ? String(d.client_id) : '',
        clientName: d.assigned_to_name || '',
      });
    } else {
      setDialCode('+91');
      setFormData({
        driverName: '', licenseNo: '', licenseExpiry: '',
        phoneNumber: '', aadhaarNumber: '', aadhaarDisplay: '', aadhaarMasked: false, status: true,
        password: '',
        photoFront: null, photoLeft: null, photoRight: null,
        clientId: '',
        clientName: '',
      });
    }
  };

  const closeModal = () => setModalMode(null);

  const styles = {
    container: {
      padding: isMobile ? '18px' : '30px',
      backgroundColor: '#f8fafc',
      height: '100%',
      overflowY: 'auto',
      boxSizing: 'border-box',
      fontFamily: MANAGEMENT_FONT
    },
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
      height: '44px',
      boxSizing: 'border-box',
      fontFamily: MANAGEMENT_FONT
    },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '30px' },
    headerActions: { display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: isMobile ? 'flex-start' : 'flex-end', alignItems: 'center' },

    grid3: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : isTablet ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, 1fr)', gap: '20px', marginBottom: '35px' },
    card: { background: "linear-gradient(135deg, #e6f0fa 0%, #f8fbff 100%)", padding: isMobile ? '20px' : '30px', borderRadius: isMobile ? '18px' : '30px', boxShadow: '0 10px 25px rgba(0,0,0,0.05)', fontFamily: MANAGEMENT_FONT },

    searchWrapper: { marginBottom: '25px', display: 'flex', justifyContent: 'flex-start' },
    filterBar: { display: 'flex', gap: '15px', alignItems: 'center', flexWrap: 'wrap' },
    dateFilterGroup: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
    filterLabel: { fontSize: '13px', fontWeight: '700', color: '#64748b', fontFamily: MANAGEMENT_FONT },
    dateInput: { width: '160px', height: '44px', padding: '0 15px', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '14px', outline: 'none', boxSizing: 'border-box', color: '#334155', fontFamily: MANAGEMENT_FONT },
    searchBarContainer: { position: 'relative', width: '100%', maxWidth: isMobile ? '100%' : '450px', display: 'flex', alignItems: 'center' },
    searchInput: {
      width: '100%', padding: '14px 50px 14px 25px', fontSize: '14px',
      borderRadius: '50px', border: 'none', outline: 'none',
      boxShadow: 'inset 2px 2px 5px #e2e8f0, inset -3px -3px 7px #ffffff, 2px 2px 10px rgba(0,0,0,0.05)',
      color: '#1F3A5F', fontFamily: MANAGEMENT_FONT
    },
    searchIcon: { position: 'absolute', right: '20px', color: '#94a3b8' },

    tableContainer: { background: '#fff', borderRadius: '20px', border: '4px solid #f1f5f9', boxShadow: '0 10px 25px rgba(0,0,0,0.05)', overflowX: 'auto', overflowY: 'hidden', marginBottom: '50px' },
    th: { textAlign: 'left', padding: '18px 20px', backgroundColor: '#1F3A5F', color:  '#ffffff', fontSize: '14px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.5px', fontFamily: MANAGEMENT_FONT },
    td: { padding: '15px 20px', borderBottom: '1px solid #f1f5f9', fontSize: '15px', color: '#1e293b', fontFamily: MANAGEMENT_FONT },

    btnPrimary: { display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', backgroundColor: '#1F3A5F', color: '#fff', border: 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: '700', fontSize: '13px', fontFamily: MANAGEMENT_FONT },
   btnWhite: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '8px',
      padding: '12px 24px',
      borderRadius: '14px',
      backgroundColor: '#fff',
      color: '#475569',
      border: '1px solid #e2e8f0',
      cursor: 'pointer',
      fontWeight: '700',
      fontSize: '17px',
      minWidth: isMobile ? 'auto' : '160px',
      height: '44px',
      boxSizing: 'border-box',
      fontFamily: MANAGEMENT_FONT
    },

    modalOverlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000, backdropFilter: 'blur(2px)', padding: '20px' },
    modalContent: { backgroundColor: '#fff', borderRadius: isMobile ? '14px' : '16px', width: '100%', maxWidth: '720px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)', fontFamily: MANAGEMENT_FONT },
    modalHeader: { padding: '18px 24px 16px', borderBottom: '1px solid #f1f5f9', borderTop: '3px solid #1F3A5F', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
    modalHeaderLeft: { display: 'flex', alignItems: 'center', gap: '12px' },
    modalHeaderIcon: { width: '38px', height: '38px', borderRadius: '10px', backgroundColor: '#eef2ff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    modalHeaderTitle: { fontSize: '15px', fontWeight: '800', color: '#1F3A5F', margin: 0, fontFamily: MANAGEMENT_FONT },
    modalHeaderSub: { fontSize: '12px', color: '#94a3b8', marginTop: '2px', fontFamily: MANAGEMENT_FONT },
    modalCloseBtn: { width: '30px', height: '30px', borderRadius: '8px', border: '1px solid #e2e8f0', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' },
    modalBody: { padding: isMobile ? '20px' : '24px', overflowY: 'auto', flex: 1 },
    modalFooter: { padding: isMobile ? '14px 20px' : '16px 24px', borderTop: '1px solid #f1f5f9', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: '10px' },

    sectionLabel: { fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.6px', color: '#94a3b8', marginBottom: '14px', fontFamily: MANAGEMENT_FONT },
    sectionDivider: { height: '1px', backgroundColor: '#f1f5f9', margin: '20px 0' },
    formGrid2: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '14px' },
    uploadGrid: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : isTablet ? 'repeat(2, 1fr)' : '1fr 1fr 1fr', gap: '15px' },

    btnCreate: { display: 'flex', alignItems: 'center', gap: '7px', height: '36px', padding: '0 20px', backgroundColor: '#1F3A5F', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontFamily: MANAGEMENT_FONT, fontWeight: '600' },
    btnCancel: { height: '36px', padding: '0 18px', backgroundColor: 'transparent', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontFamily: MANAGEMENT_FONT, color: '#64748b', fontWeight: '500' },

    toastWrap: { position: 'fixed', top: '24px', right: '24px', zIndex: 1500 },
    toast: { minWidth: '320px', maxWidth: '420px', padding: '14px 18px', borderRadius: '14px', boxShadow: '0 18px 40px rgba(15, 23, 42, 0.18)', color: '#fff', fontSize: '14px', fontWeight: '600', fontFamily: MANAGEMENT_FONT },
    toastSuccess: { backgroundColor: '#166534' },
    toastError: { backgroundColor: '#b91c1c' },
    toastInfo: { backgroundColor: '#1F3A5F' },
    notificationOverlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1600, padding: '24px' },
    notificationBox: { width: '100%', maxWidth: '460px', backgroundColor: '#fff', borderRadius: '24px', boxShadow: '0 30px 65px rgba(15, 23, 42, 0.18)', overflow: 'hidden', border: '1px solid rgba(15, 23, 42, 0.08)', fontFamily: MANAGEMENT_FONT },
    notificationHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', borderBottom: '1px solid #e5e7eb' },
    notificationTitle: { fontSize: '16px', fontWeight: '800', color: '#111827', fontFamily: MANAGEMENT_FONT },
    notificationClose: { border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280' },
    notificationBody: { padding: '20px 24px', fontSize: '14px', color: '#334155', lineHeight: 1.7, fontFamily: MANAGEMENT_FONT },
    notificationFooter: { padding: '0 24px 24px', display: 'flex', justifyContent: 'flex-end', gap: '12px' },
  };

  return (
    <div style={styles.container}>
      <style>{`
        tr:hover td { background-color: #f0f4ff !important; transition: 0.1s; }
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
        <div style={styles.notificationOverlay} onClick={closeDeleteModal}>
          <div style={styles.notificationBox} onClick={(e) => e.stopPropagation()}>
            <div style={styles.notificationHeader}>
              <span style={styles.notificationTitle}>Confirm Delete</span>
              <button onClick={closeDeleteModal} style={styles.notificationClose}>
                <X size={18} />
              </button>
            </div>
            <div style={styles.notificationBody}>
              Are you sure you want to delete this driver? This action cannot be undone.
            </div>
            <div style={styles.notificationFooter}>
              <button type="button" style={styles.btnWhite} onClick={closeDeleteModal}>Cancel</button>
              <button
                type="button"
                style={{ ...styles.btnPrimary, backgroundColor: '#dc2626' }}
                onClick={confirmDelete}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div style={styles.header}>
        <div>
          <h2 style={{ fontSize: '28px', fontWeight: '800', color: '#1F3A5F', margin: 0, display: 'flex', alignItems: 'center', gap: '12px' }}>
            <User size={32} />
            Driver Management
          </h2>
          <p style={{ marginTop: '6px', marginLeft: '44px', fontSize: '14px', color: '#64748b', fontWeight: '700' }}>
            Manage driver profiles, licenses, and identification records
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
              <button style={styles.btnWhite} onClick={() => importInputRef.current?.click()}>
                <Upload size={18}  />
                <span>Import Excel</span>
              </button>
            </>
          )}
          {String(userData?.role).toLowerCase() !== 'superadmin' && (
            <button style={styles.btnSave} onClick={exportDriverReport}>
              <span>Export Report</span>
            </button>
          )}
          {String(userData?.role).toLowerCase() !== 'superadmin' && (
            <button style={styles.btnSave} onClick={() => openModal('add')}>
              <Plus size={20} strokeWidth={2.5} />
              <span>Add New Driver</span>
            </button>
          )}
        </div>
      </div>

      {/* FILTER BAR */}
      <div style={{ ...styles.searchWrapper, ...styles.filterBar }}>
        <div style={styles.searchBarContainer}>
          <input
            style={styles.searchInput}
            placeholder="SEARCH DRIVERS..."
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
          />
          <Search size={20} style={styles.searchIcon} />
        </div>

        <div style={styles.dateFilterGroup}>
          <label style={styles.filterLabel}>FROM:</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            style={styles.dateInput}
          />
          <label style={styles.filterLabel}>TO:</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            style={styles.dateInput}
          />
        </div>
      </div>

      {/* TABLE */}
      <div style={styles.tableContainer}>
        <table style={{ width: '100%', minWidth: isMobile ? '860px' : '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={styles.th}>Driver Name</th>
              <th style={styles.th}>License No.</th>
              <th style={styles.th}>Phone</th>
              <th style={styles.th}>Date of Birth</th>
              <th style={styles.th}>Status</th>
              <th style={styles.th}>KM Travelled</th>
              {isAdmin && <th style={styles.th}>Assigned To</th>}
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredDrivers.length > 0 ? filteredDrivers.map(d => (
              <tr key={d.id}>
                <td style={styles.td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '50%', backgroundColor: '#1F3A5F', display: 'flex', justifyContent: 'center', alignItems: 'center', fontWeight: 'bold', color: '#fff', flexShrink: 0 }}>
                      {d.driver_name ? d.driver_name[0].toUpperCase() : 'D'}
                    </div>
                    <b>{d.driver_name}</b>
                  </div>
                </td>
                <td style={styles.td}>{d.license_no}</td>
                <td style={styles.td}>{formatPhoneDisplay(d.phone_number)}</td>
                <td style={styles.td}>{formatDateDisplay(d.password)}</td>
                <td style={styles.td}>
                  <span style={getStatusBadgeStyle(d.status)}>
                    {d.status ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td style={styles.td}>{Number(d.km_travelled || 0).toFixed(2)} km</td>
                {isAdmin && (
                  <td style={styles.td}>
                    <span style={assignmentBadgeStyle}>
                      {d.assigned_to_name?.trim() || getClientName(d.client_id)}
                    </span>
                  </td>
                )}
                <td style={styles.td}>
                  <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
                    <Eye size={18} color="#6366f1" style={{ cursor: 'pointer' }} onClick={() => openModal('view', d)} />
                    {String(userData?.role).toLowerCase() !== 'superadmin' && (
                      <Pencil size={18} color="#f59e0b" style={{ cursor: 'pointer' }} onClick={() => openModal('edit', d)} />
                    )}
                    {String(userData?.role).toLowerCase() !== 'superadmin' && (
                      <Trash2 size={18} color="#ef4444" style={{ cursor: 'pointer' }} onClick={() => handleDelete(d.id)} />
                    )}
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={isAdmin ? 8 : 7} style={{ padding: '50px', textAlign: 'center', color: '#94a3b8' }}>No drivers found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* VIEW MODAL */}
      {modalMode === 'view' && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <div style={styles.modalHeaderLeft}>
                <div style={styles.modalHeaderIcon}>
                  <User size={18} color="#4f63d2" />
                </div>
                <div>
                  <div style={styles.modalHeaderTitle}>Driver Details</div>
                  <div style={styles.modalHeaderSub}>License and identification information</div>
                </div>
              </div>
              <button style={styles.modalCloseBtn} onClick={closeModal}>
                <X size={16} />
              </button>
            </div>
            <div style={styles.modalBody}>
              <ViewRow isMobile={isMobile} label="Driver Name" value={formData.driverName} />
              <ViewRow isMobile={isMobile} label="License No." value={formData.licenseNo} />
              <ViewRow isMobile={isMobile} label="License Expiry" value={formData.licenseExpiry} />
              <ViewRow isMobile={isMobile} label="Date of Birth" value={formatDateDisplay(formData.password)} />
              <ViewRow isMobile={isMobile} label="Phone Number" value={formatPhoneDisplay(`${dialCode}${formData.phoneNumber || ''}`)} />
              <ViewRow isMobile={isMobile} label="AADHAAR Number" value={formData.aadhaarDisplay || formatAadhaarDisplay(formData.aadhaarNumber)} />
              <ViewRow isMobile={isMobile} label="Status" value={formData.status ? 'Active' : 'Inactive'} />
              {isAdmin && (
                <ViewRow isMobile={isMobile} label="Assigned To" value={formData.clientName || getClientName(formData.clientId)} />
              )}

              <div style={styles.sectionDivider} />
              <div style={styles.sectionLabel}>Identification Photos</div>
              <div style={styles.uploadGrid}>
                <PhotoBox label="Front Face" id="front" photo={formData.photoFront} mode="view" onView={() => setFullScreenImage(formData.photoFront)} />
                <PhotoBox label="Left Face" id="left" photo={formData.photoLeft} mode="view" onView={() => setFullScreenImage(formData.photoLeft)} />
                <PhotoBox label="Right Face" id="right" photo={formData.photoRight} mode="view" onView={() => setFullScreenImage(formData.photoRight)} />
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button type="button" style={styles.btnCancel} onClick={closeModal}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT MODAL */}
      {(modalMode === 'add' || modalMode === 'edit') && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <div style={styles.modalHeaderLeft}>
                <div style={styles.modalHeaderIcon}>
                  <User size={18} color="#4f63d2" />
                </div>
                <div>
                  <div style={styles.modalHeaderTitle}>
                    {modalMode === 'add' ? 'Add New Driver' : 'Edit Driver'}
                  </div>
                  <div style={styles.modalHeaderSub}>
                    {modalMode === 'add' ? 'Register a new driver profile' : 'Update this driver\u2019s details'}
                  </div>
                </div>
              </div>
              <button style={styles.modalCloseBtn} onClick={closeModal}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} style={{ display: 'contents' }}>
              <div style={styles.modalBody}>

                {/* Section 1: Personal Details */}
                <div style={styles.sectionLabel}>Personal Details</div>
                <div style={styles.formGrid2}>
                  <FormField icon={<User size={14} />} label="Driver Name" name="driverName" value={formData.driverName} onChange={handleInputChange} maxLength="50" required />

                  <div style={fieldGroupStyle}>
                    <label style={fieldLabelStyle}>Phone Number <span style={{ color: '#ef4444' }}>*</span></label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <div ref={dialCodeRef} style={{ position: 'relative', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => setDialCodeOpen((prev) => !prev)}
                          style={{
                            height: '38px', padding: '0 10px',
                            border: '1px solid #e2e8f0', borderRadius: '8px',
                            backgroundColor: '#f8fafc',
                            fontSize: '13px', fontFamily: MANAGEMENT_FONT,
                            color: '#334155', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', gap: '5px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {isoToFlag(selectedCountry?.iso || 'IN')} {dialCode}
                        </button>
                        {dialCodeOpen && (
                          <div style={{ position: 'absolute', top: '42px', left: 0, width: '240px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', boxShadow: '0 10px 25px rgba(0,0,0,0.12)', zIndex: 20, display: 'flex', flexDirection: 'column' }}>
                            <input
                              autoFocus
                              value={dialCodeSearch}
                              onChange={(e) => setDialCodeSearch(e.target.value)}
                              placeholder="Search country or code"
                              style={{ margin: '8px', padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '13px', fontFamily: MANAGEMENT_FONT, outline: 'none', boxSizing: 'border-box' }}
                            />
                            <div style={{ overflowY: 'auto', maxHeight: '220px', borderTop: '1px solid #f1f5f9' }}>
                              {filteredCountryCodes.length === 0 ? (
                                <div style={{ padding: '10px 14px', fontSize: '13px', fontFamily: MANAGEMENT_FONT, color: '#94a3b8' }}>No matches</div>
                              ) : filteredCountryCodes.map((c) => (
                                <div
                                  key={c.iso}
                                  onClick={() => selectDialCode(c.dial)}
                                  style={{ padding: '8px 14px', fontSize: '13px', fontFamily: MANAGEMENT_FONT, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '10px', backgroundColor: c.dial === dialCode ? '#f1f5f9' : 'transparent' }}
                                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#f8fafc'; }}
                                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = c.dial === dialCode ? '#f1f5f9' : 'transparent'; }}
                                >
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{isoToFlag(c.iso)} {c.name}</span>
                                  <span style={{ color: '#64748b', flexShrink: 0 }}>{c.dial}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      <div style={{ ...inputWrapStyle, flex: 1 }}>
                        <span style={inputIconStyle}><Phone size={14} /></span>
                        <input
                          name="phoneNumber"
                          value={formData.phoneNumber || ''}
                          onChange={handleInputChange}
                          placeholder={`${phoneMaxLength} digits`}
                          required
                          inputMode="numeric"
                          maxLength={phoneMaxLength}
                          style={inputStyledStyle}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div style={{ ...styles.formGrid2, marginTop: '14px' }}>
                  <FormField icon={<Calendar size={14} />} label="Date of Birth" name="password" type="date" value={formData.password} onChange={handleInputChange} required />
                  <FormField icon={<Fingerprint size={14} />} label="AADHAAR Number" name="aadhaarNumber" value={formData.aadhaarNumber} onChange={handleInputChange} maxLength="12" inputMode="numeric" required={modalMode === 'add'} placeholder={modalMode === 'edit' ? 'Leave blank to keep existing Aadhaar' : ''} />
                </div>

                <div style={styles.sectionDivider} />

                {/* Section 2: License & Assignment */}
                <div style={styles.sectionLabel}>License &amp; Assignment</div>
                <div style={styles.formGrid2}>
                  <FormField icon={<CreditCard size={14} />} label="License No." name="licenseNo" value={formData.licenseNo} onChange={handleInputChange} maxLength="16" required />
                  <FormField icon={<Calendar size={14} />} label="License Expiry" name="licenseExpiry" type="date" value={formData.licenseExpiry} onChange={handleInputChange} required />
                </div>

                <div style={{ marginTop: '14px' }}>
                  <div style={fieldGroupStyle}>
                    <label style={fieldLabelStyle}>Status</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button type="button" style={statusBtnStyle(formData.status === true, true)} onClick={() => setFormData({ ...formData, status: true })}>
                        Active
                      </button>
                      <button type="button" style={statusBtnStyle(formData.status === false, false)} onClick={() => setFormData({ ...formData, status: false })}>
                        Inactive
                      </button>
                    </div>
                  </div>
                </div>

                {isAdmin && (
                  <div style={{ marginTop: '14px' }}>
                    <div style={fieldGroupStyle}>
                      <label style={fieldLabelStyle}>
                        Assign To (Client) <span style={{ color: '#94a3b8', fontWeight: '500' }}>(optional)</span>
                      </label>
                      <select
                        name="clientId"
                        value={formData.clientId || ''}
                        onChange={handleInputChange}
                        style={selectStyledStyle}
                      >
                        <option value="">Not Assigned</option>
                        {clients.map(c => (
                          <option key={c.id} value={String(c.id)}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div style={styles.sectionDivider} />

                {/* Section 3: Identification Photos */}
                <div style={styles.sectionLabel}>Identification Photos</div>
                <div style={styles.uploadGrid}>
                  <PhotoBox label="Front Face" id="front" photo={formData.photoFront} mode={modalMode} onUpload={(e) => handlePhotoUpload(e, 'photoFront')} onView={() => setFullScreenImage(formData.photoFront)} />
                  <PhotoBox label="Left Face" id="left" photo={formData.photoLeft} mode={modalMode} onUpload={(e) => handlePhotoUpload(e, 'photoLeft')} onView={() => setFullScreenImage(formData.photoLeft)} />
                  <PhotoBox label="Right Face" id="right" photo={formData.photoRight} mode={modalMode} onUpload={(e) => handlePhotoUpload(e, 'photoRight')} onView={() => setFullScreenImage(formData.photoRight)} />
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button type="button" style={styles.btnCancel} onClick={closeModal}>Cancel</button>
                <button type="submit" disabled={loading} style={{ ...styles.btnCreate, opacity: loading ? 0.65 : 1, cursor: loading ? 'not-allowed' : 'pointer' }}>
                  {loading ? 'Saving...' : modalMode === 'add' ? 'Add Driver' : 'Update Driver'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULL SCREEN IMAGE */}
      {fullScreenImage && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', backgroundColor: 'rgba(0,0,0,0.9)', zIndex: 2000, display: 'flex', justifyContent: 'center', alignItems: 'center' }} onClick={() => setFullScreenImage(null)}>
          <X size={40} color="white" style={{ position: 'absolute', top: '20px', right: '20px', cursor: 'pointer' }} />
          <img src={fullScreenImage} alt="Full view" style={{ maxWidth: '90%', maxHeight: '90%', borderRadius: '10px' }} />
        </div>
      )}
    </div>
  );
};

const FormField = ({ icon, label, name, value, onChange, type = 'text', maxLength, inputMode, required, placeholder }) => (
  <div style={fieldGroupStyle}>
    <label style={fieldLabelStyle}>{label}{required && <span style={{ color: '#ef4444' }}> *</span>}</label>
    <div style={inputWrapStyle}>
      <span style={inputIconStyle}>{icon}</span>
      <input
        type={type}
        name={name}
        value={value || ''}
        onChange={onChange}
        maxLength={maxLength}
        inputMode={inputMode}
        required={required}
        placeholder={placeholder}
        style={inputStyledStyle}
      />
    </div>
  </div>
);

const ViewRow = ({ label, value, isMobile }) => (
  <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: isMobile ? '8px' : 0, marginBottom: '22px', alignItems: isMobile ? 'stretch' : 'center' }}>
    <div style={{ width: isMobile ? '100%' : '180px', fontSize: '14px', fontWeight: '700', fontFamily: MANAGEMENT_FONT, color: '#1F3A5F', flexShrink: 0 }}>{label}</div>
    <div style={{ flex: 1 }}>
      <input
        readOnly
        value={value || 'N/A'}
        style={{ width: '100%', height: '40px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', fontFamily: MANAGEMENT_FONT, fontWeight: '500', color: '#334155', boxSizing: 'border-box', backgroundColor: '#fcfcfc' }}
      />
    </div>
  </div>
);

const PhotoBox = ({ label, id, photo, mode, onUpload, onView }) => (
  <div style={{ border: '1px dashed #cbd5e1', borderRadius: '10px', padding: '15px', textAlign: 'center', backgroundColor: '#fdfdfd', fontFamily: MANAGEMENT_FONT }}>
    <span style={{ fontSize: '12px', color: '#64748b', display: 'block', marginBottom: '10px', fontWeight: '700', fontFamily: MANAGEMENT_FONT }}>{label}</span>
    {mode === 'view' ? (
      photo ? <img src={photo} alt={label} style={{ height: '80px', borderRadius: '6px', cursor: 'pointer' }} onClick={onView} /> : <span style={{ fontSize: '12px', fontFamily: MANAGEMENT_FONT, color: '#94a3b8' }}>No Photo</span>
    ) : (
      <>
        <input type="file" id={`file-${id}`} hidden onChange={onUpload} accept="image/*" />
        <label htmlFor={`file-${id}`} style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
          {photo ? <img src={photo} alt="Preview" style={{ height: '80px', borderRadius: '6px' }} /> : <><Camera color="#94a3b8" size={24} /><span style={{ fontSize: '11px', fontFamily: MANAGEMENT_FONT, color: '#64748b' }}>Upload</span></>}
        </label>
      </>
    )}
  </div>
);

export default DriverManagement;