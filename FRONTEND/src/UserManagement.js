import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Users, Shield, UserCheck, 
  UserPlus, Edit2, Trash2, X, Eye, EyeOff, Search,
  User, AtSign, Mail, Lock, Phone,
  Bold,UserRound,UserCircle,IdCard
} from 'lucide-react';
import useViewport from './useViewport';
import { getLocalPhoneLength, getPhoneValidationMessage, isValidLocalPhoneNumber, limitPhoneDigits } from './utils/phoneNumberRules';

const BASE = process.env.REACT_APP_API_BASE_URL;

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

const getRoleBadgeStyle = (role) => {
  const isAdmin = String(role).toLowerCase() === 'admin';
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 12px',
    borderRadius: '999px',
    fontSize: '11px',
    fontWeight: '800',
    fontFamily: "'Inter', sans-serif",
    textTransform: 'uppercase',
    letterSpacing: '0.3px',
    border: `1px solid ${isAdmin ? '#06b6d4' : '#22c55e'}`,
    color: isAdmin ? '#0e7490' : '#15803d',
    backgroundColor: isAdmin ? '#ecfeff' : '#f0fdf4',
  };
};

// Password strength scorer
const getPasswordStrength = (val) => {
  if (!val) return { score: 0, label: '', color: '' };
  let score = 0;
  if (val.length >= 8) score++;
  if (/[A-Z]/.test(val)) score++;
  if (/[0-9]/.test(val)) score++;
  if (/[^A-Za-z0-9]/.test(val)) score++;
  const map = [
    { label: 'Weak',   color: '#ef4444' },
    { label: 'Weak',   color: '#ef4444' },
    { label: 'Fair',   color: '#f59e0b' },
    { label: 'Good',   color: '#22c55e' },
    { label: 'Strong', color: '#16a34a' },
  ];
  return { score, ...map[score] };
};

// ------------------------------------------------------------------------

export default function UserManagement({ userData }) {
  const { isMobile, isTablet } = useViewport();
  const [dbUsers, setDbUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notification, setNotification] = useState(null);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  
  const [showModal, setShowModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);         
  const [currentUserId, setCurrentUserId] = useState(null);   
  const [selectedUser, setSelectedUser] = useState(null);    
  const [showPassword, setShowPassword] = useState(false); 
  const [changePassword, setChangePassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dialCode, setDialCode] = useState('+91');
  const [dialCodeOpen, setDialCodeOpen] = useState(false);
  const [dialCodeSearch, setDialCodeSearch] = useState('');
  const dialCodeRef = useRef(null);

  const initialForm = {
    fullName: '', username: '', phone: '',
    email: '', password: '', role: 'User'
  };

  const [formData, setFormData] = useState(initialForm);

  const getHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      'x-client-id': String(userData?.client_id || userData?.id || ''),
      'x-role': (userData?.role || '').toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  };

  const fetchUsers = async () => {
    if (!userData) return;
    try {
      const response = await fetch(`${BASE}/api/users`, {
        method: 'GET',
        headers: getHeaders()
      });
      const data = await response.json();
      setDbUsers(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Fetch Error:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchUsers(); }, [userData]);

  useEffect(() => {
    if (!notification) return undefined;
    const timeoutId = setTimeout(() => setNotification(null), 3000);
    return () => clearTimeout(timeoutId);
  }, [notification]);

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
    setFormData((prev) => ({ ...prev, phone: limitPhoneDigits(prev.phone, dial) }));
    setDialCodeOpen(false);
    setDialCodeSearch('');
  };

  const selectedCountry = COUNTRY_CODES.find((c) => c.dial === dialCode);
  const phoneMaxLength = getLocalPhoneLength(dialCode);

  const filteredUsers = useMemo(() => {
    const s = globalSearch.toLowerCase();
    return dbUsers.filter(u => 
      (u.full_name || '').toLowerCase().includes(s) ||
      (u.username || '').toLowerCase().includes(s) ||
      (u.phone_number || '').toLowerCase().includes(s) ||
      (u.email_address || '').toLowerCase().includes(s)
    );
  }, [dbUsers, globalSearch]);

  const closeNotification = () => setNotification(null);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === 'phone') {
      setFormData({ ...formData, phone: limitPhoneDigits(value, dialCode) });
      return;
    }
    setFormData({ ...formData, [name]: value });
  };

  const showNotification = (message, type = 'error', mode = 'modal') => {
    setNotification({ message, type, mode });
  };

  const getErrorMessage = async (response, fallbackMessage) => {
    try {
      const errorData = await response.json();
      return errorData.message || errorData.error || fallbackMessage;
    } catch (error) {
      return fallbackMessage;
    }
  };

  const handleView = (user) => {
    console.info('[UserManagement] Viewed user:', user.client_id);
    setSelectedUser(user);
    setShowViewModal(true);
  };

  const openCreateModal = () => {
    setIsEditing(false);
    setCurrentUserId(null);
    setFormData(initialForm);
    setDialCode('+91');
    setDialCodeOpen(false);
    setDialCodeSearch('');
    setShowPassword(false);
    setChangePassword(false);
    setShowModal(true);
  };

  const closeFormModal = () => {
    setShowModal(false);
    setIsEditing(false);
    setCurrentUserId(null);
    setFormData(initialForm);
    setDialCode('+91');
    setDialCodeOpen(false);
    setDialCodeSearch('');
    setShowPassword(false);
    setChangePassword(false);
  };

  const handleEdit = (user) => {
    const { dialCode: parsedDialCode, number } = splitPhoneNumber(user.phone_number);
    setIsEditing(true);
    setCurrentUserId(user.client_id);
    setShowPassword(false);
    setChangePassword(false);
    setDialCode(parsedDialCode);
    setDialCodeOpen(false);
    setDialCodeSearch('');
    setFormData({
      fullName: user.full_name || '',
      username: user.username || '',
      phone: number,
      email: user.email_address || '',
      password: '',
      role: user.role || 'User'
    });
    setShowModal(true);
  };

  const getValidationError = () => {
    const trimmedEmail = formData.email.trim();
    if (!formData.fullName.trim()) return 'Full Name is required.';
    if (!formData.username.trim()) return 'Username is required.';
    if (!formData.phone.trim()) return 'Phone Number is required.';
    if (!isValidLocalPhoneNumber(formData.phone, dialCode)) {
      return getPhoneValidationMessage(dialCode);
    }
    if (!trimmedEmail) return 'Email is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) return 'Please enter a valid email address.';
    if (!isEditing && !formData.password.trim()) return 'Password is required.';
    if (isEditing && changePassword && !formData.password.trim()) return 'New Password is required.';
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const validationError = getValidationError();
    if (validationError) {
      showNotification(validationError);
      return;
    }

    const trimmedPassword = formData.password.trim();
    const fullPhone = `${dialCode}${formData.phone.trim()}`;
    const url = isEditing 
      ? `${BASE}/api/users/${currentUserId}` 
      : `${BASE}/api/users`;
    const method = isEditing ? 'PUT' : 'POST';
    const payload = {
      ...formData,
      fullName: formData.fullName.trim(),
      username: formData.username.trim(),
      phone: fullPhone,
      email: formData.email.trim(),
      ...((!isEditing || changePassword) && trimmedPassword ? { password: trimmedPassword } : {})
    };

    try {
      setSaving(true);
      const response = await fetch(url, {
        method,
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        showNotification(
          isEditing ? 'User updated successfully.' : 'User created successfully.',
          'success',
          'toast'
        );
        closeFormModal();
        fetchUsers();
      } else {
        const errorMessage = await getErrorMessage(response, 'Unable to save user.');
        showNotification(errorMessage);
      }
    } catch (error) {
      console.error("Error saving user:", error);
      showNotification('Network error: Could not connect to the backend.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (client_id) => setDeleteTargetId(client_id);
  const closeDeleteModal = () => setDeleteTargetId(null);

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      const response = await fetch(`${BASE}/api/users/${deleteTargetId}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      if (response.ok) {
        showNotification('User deleted successfully.', 'success', 'toast');
        closeDeleteModal();
        fetchUsers();
      } else {
        const errorMessage = await getErrorMessage(response, 'Failed to delete user.');
        showNotification(errorMessage);
      }
    } catch (error) {
      console.error("Delete failed:", error);
      showNotification('Network error: Could not delete user.');
    }
  };

  const pwStrength = getPasswordStrength(formData.password);

  const styles = {
    container: { 
      padding: isMobile ? '18px' : '30px', 
      backgroundColor: '#f8fafc', 
      height: '100%',
      overflowY: 'auto',
      scrollbarWidth: 'thin',
      boxSizing: 'border-box',
      fontFamily: "'Inter', sans-serif" 
    },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '30px' },
    searchWrapper: { marginBottom: '25px', display: 'flex', justifyContent: 'flex-start' },
    searchBarContainer: { position: 'relative', width: '100%', maxWidth: isMobile ? '100%' : '450px', display: 'flex', alignItems: 'center' },
    searchInput: { width: '100%', padding: '14px 50px 14px 25px', fontSize: '14px', borderRadius: '50px', border: 'none', outline: 'none', boxShadow: 'inset 2px 2px 5px #e2e8f0, inset -3px -3px 7px #ffffff, 2px 2px 10px rgba(0,0,0,0.05)', color: '#1F3A5F' },
    grid3: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : isTablet ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, 1fr)', gap: '20px', marginBottom: '35px' },
    card: { background: "linear-gradient(135deg, #e6f0fa 0%, #f8fbff 100%)", padding: isMobile ? '20px' : '30px', borderRadius: isMobile ? '18px' : '30px', boxShadow: '0 10px 25px rgba(0,0,0,0.05)' },
    tableContainer: { background:'#fff', borderRadius: '20px', border: '4px solid #f1f5f9', boxShadow: '0 10px 25px rgba(0,0,0,0.05)', overflowX: 'auto', overflowY: 'hidden' },
    th: { textAlign: 'left', padding: '18px 20px', backgroundColor:'#1F3A5F', color: '#ffffff', fontSize: '14px', fontWeight: 'bold', textTransform: 'uppercase' },
    td: { padding: '18px 20px', borderBottom: '1px solid #f1f5f9' },
    modalOverlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
    modalContent: { backgroundColor: '#fff', borderRadius: isMobile ? '14px' : '16px', width: '100%', maxWidth: '620px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)' },

    // --- Redesigned modal header ---
    modalHeader: {
      padding: '18px 24px 16px',
      borderBottom: '1px solid #f1f5f9',
      borderTop: '3px solid #1F3A5F',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    modalHeaderLeft: { display: 'flex', alignItems: 'center', gap: '12px' },
    modalHeaderIcon: {
      width: '38px', height: '38px', borderRadius: '10px',
      backgroundColor: '#eef2ff',
      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    },
    modalHeaderTitle: { fontSize: '15px', fontWeight: '800', color: '#1F3A5F', margin: 0 },
    modalHeaderSub: { fontSize: '12px', fontWeight: '580',color: '#42464b', marginTop: '2px' },
    modalCloseBtn: {
      width: '30px', height: '30px', borderRadius: '8px',
      border: '1px solid #e2e8f0', background: 'transparent',
      cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: '#94a3b8',
    },

    modalBody: { padding: isMobile ? '20px' : '24px', overflowY: 'auto', flex: 1 },
    modalFooter: {
      padding: isMobile ? '14px 20px' : '16px 24px',
      borderTop: '1px solid #f1f5f9',
      backgroundColor: '#f8fafc',
      display: 'flex', justifyContent: 'flex-end', gap: '10px',
    },

    // Section label
    sectionLabel: {
      fontSize: '11px', fontWeight: '700', textTransform: 'uppercase',
      letterSpacing: '0.6px', color: '#94a3b8', marginBottom: '14px',
    },
    sectionDivider: { height: '1px', backgroundColor: '#f1f5f9', margin: '20px 0' },

    // Two-column grid for form rows
    formGrid2: {
      display: 'grid',
      gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
      gap: '14px',
    },

    // Field label + input stacked
    fieldGroup: { display: 'flex', flexDirection: 'column', gap: '5px' },
    fieldLabel: { fontSize: '12px', fontWeight: '600', color: '#64748b' },
    inputWrap: { position: 'relative', display: 'flex', alignItems: 'center' },
    inputIcon: {
      position: 'absolute', left: '10px', pointerEvents: 'none',
      color: '#94a3b8', display: 'flex', alignItems: 'center',
    },
    inputStyled: {
      width: '100%', height: '38px',
      padding: '0 10px 0 34px',
      borderRadius: '8px', border: '1px solid #e2e8f0',
      fontSize: '13px', fontFamily: "'Inter', sans-serif",
      fontWeight: '500', color: '#334155',
      backgroundColor: '#fff', boxSizing: 'border-box',
      outline: 'none',
    },

    // Role segmented toggle
    roleToggle: { display: 'flex', gap: '8px', marginTop: '2px' },
    roleBtn: (active, isAdmin) => ({
      flex: 1, height: '38px', borderRadius: '8px',
      border: active
        ? `1.5px solid ${isAdmin ? '#06b6d4' : '#22c55e'}`
        : '1px solid #e2e8f0',
      backgroundColor: active
        ? (isAdmin ? '#ecfeff' : '#f0fdf4')
        : '#f8fafc',
      color: active
        ? (isAdmin ? '#0e7490' : '#15803d')
        : '#94a3b8',
      fontFamily: "'Inter', sans-serif",
      fontSize: '13px', fontWeight: active ? '700' : '500',
      cursor: 'pointer',
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px',
      transition: 'all 0.15s',
    }),
    roleDot: (isAdmin) => ({
      width: '7px', height: '7px', borderRadius: '50%',
      backgroundColor: isAdmin ? '#06b6d4' : '#22c55e',
    }),

    // Password eye toggle
    pwEye: {
      position: 'absolute', right: '10px',
      background: 'none', border: 'none', cursor: 'pointer',
      color: '#94a3b8', display: 'flex', alignItems: 'center', padding: 0,
    },

    // Password strength bars
    pwStrengthWrap: { display: 'flex', gap: '4px', alignItems: 'center', marginTop: '6px' },
    pwBar: (filled, color) => ({
      height: '3px', borderRadius: '2px', flex: 1,
      backgroundColor: filled ? color : '#e2e8f0',
      transition: 'background-color 0.2s',
    }),
    pwLabel: { fontSize: '11px', color: '#94a3b8', minWidth: '42px' },

    // Checkbox row (change password)
    checkboxRow: { display: 'flex', alignItems: 'center', gap: '10px' },
    checkbox: { width: '16px', height: '16px', cursor: 'pointer' },
    checkboxLabel: { fontSize: '13px', color: '#1F3A5F', fontWeight: '600', cursor: 'pointer' },

    // Buttons
    btnPrimary: { display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 24px', backgroundColor: '#1F3A5F', color: '#fff', border: 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold' },
    btnAddUser: {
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
      fontFamily: "'Inter', sans-serif",
      cursor: 'pointer',
      height: '44px',
      boxSizing: 'border-box'
    },
    btnCreate: {
      display: 'flex', alignItems: 'center', gap: '7px',
      height: '36px', padding: '0 20px',
      backgroundColor: '#1F3A5F', color: '#fff',
      border: 'none', borderRadius: '8px', cursor: 'pointer',
      fontSize: '13px', fontFamily: "'Inter', sans-serif", fontWeight: '600',
    },
    btnCancel: {
      height: '36px', padding: '0 18px',
      backgroundColor: 'transparent', border: 'none',
      borderRadius: '8px', cursor: 'pointer',
      fontSize: '13px', fontFamily: "'Inter', sans-serif",
      color: '#64748b', fontWeight: '500',
    },
    btnWhite: { padding: '12px 24px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold', color: '#64748b' },

    // View modal (unchanged)
    formRow: { display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: isMobile ? '8px' : 0, marginBottom: '22px', alignItems: isMobile ? 'stretch' : 'center' },
    labelCol: { width: isMobile ? '100%' : '180px', fontSize: '14px', fontWeight: '700', color: '#1F3A5F', flexShrink: 0 },
    inputCol: { flex: 1, position: 'relative' },
    label: { fontSize: '12px', fontWeight: '600', display: 'block', marginBottom: '5px' },
    input: { width: '100%', height: '40px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', fontFamily: "'Inter', sans-serif", fontWeight: '500', color: '#334155', boxSizing: 'border-box' },
    select: { width: '100%', height: '40px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', fontFamily: "'Inter', sans-serif", fontWeight: '500', color: '#334155', backgroundColor: '#fff' },

    // Notifications / toast (unchanged)
    toastWrap: { position: 'fixed', top: '24px', right: '24px', zIndex: 1500 },
    toast: { minWidth: '320px', maxWidth: '420px', padding: '14px 18px', borderRadius: '14px', boxShadow: '0 18px 40px rgba(15, 23, 42, 0.18)', color: '#fff', fontSize: '14px', fontWeight: '600' },
    toastSuccess: { backgroundColor: '#166534' },
    toastError: { backgroundColor: '#b91c1c' },
    toastInfo: { backgroundColor: '#1F3A5F' },
    notificationOverlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1600, padding: '24px' },
    notificationBox: { width: '100%', maxWidth: '460px', backgroundColor: '#fff', borderRadius: '24px', boxShadow: '0 30px 65px rgba(15, 23, 42, 0.18)', overflow: 'hidden', border: '1px solid rgba(15, 23, 42, 0.08)' },
    notificationHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 24px', borderBottom: '1px solid #e5e7eb' },
    notificationTitle: { fontSize: '16px', fontWeight: '800', color: '#111827' },
    notificationClose: { border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280' },
    notificationBody: { padding: '20px 24px', fontSize: '14px', color: '#334155', lineHeight: 1.7 },
    notificationFooter: { padding: '0 24px 24px', display: 'flex', justifyContent: 'flex-end', gap: '12px' },
  };

  return (
    <div className="user-management-scroll" style={styles.container}>
      <style>{`
      tr:hover td { background-color: #f0f4ff !important; transition: 0.2s; }
    `}</style>
      {notification && notification.mode === 'toast' && (
        <div style={styles.toastWrap}>
          <div style={{ ...styles.toast, ...(notification.type === 'success' ? styles.toastSuccess : notification.type === 'info' ? styles.toastInfo : styles.toastError) }}>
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
              <button onClick={closeNotification} style={styles.notificationClose}><X size={18} /></button>
            </div>
            <div style={styles.notificationBody}>{notification.message}</div>
            <div style={styles.notificationFooter}>
              <button style={styles.btnPrimary} onClick={closeNotification}>OK</button>
            </div>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div style={styles.header}>
        <div>
          <h2 style={{ fontSize: '28px', fontWeight: '800', color: '#1F3A5F', margin: 0, display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Users size={32} />
            User Management
          </h2>
          <p style={{ marginTop: '6px', marginLeft: '44px', fontSize: '14px', color: '#64748b', fontWeight: '700' }}>
            Create and manage access credentials for administrators and clients.
          </p>
        </div>
        <button style={styles.btnAddUser} onClick={openCreateModal}>
          <UserPlus size={20} /> Add New User
        </button>
      </div>

      {/* STAT CARDS */}
      <div style={styles.grid3}>
        {[
          { label: 'Total Accounts', val: dbUsers.length, icon: <Users size={30} color="#6366f1" />, accent: '#6366f1', iconBg: '#eef2ff' },
          { label: 'Admins', val: dbUsers.filter(u => u.role === 'Admin').length, icon: <Shield size={30} color="#06b6d4" />, accent: '#06b6d4', iconBg: '#ecfeff' },
          { label: 'Users', val: dbUsers.filter(u => u.role === 'User').length, icon: <UserCheck size={30} color="#22c55e" />, accent: '#22c55e', iconBg: '#f0fdf4' },
        ].map((item, i) => (
          <div key={i} style={{ ...styles.card, borderTop: `4px solid ${item.accent}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
              <span style={{ color: '#64748b', fontSize: '20px', fontWeight: '700' }}>{item.label}</span>
              <div style={{ backgroundColor: item.iconBg, padding: '5px', borderRadius: '6px' }}>{item.icon}</div>
            </div>
            <div style={{ fontSize: '24px', fontWeight: 'bold' }}>{item.val}</div>
          </div>
        ))}
      </div>

      {/* SEARCH BAR */}
      <div style={styles.searchWrapper}>
        <div style={styles.searchBarContainer}>
          <input
            style={styles.searchInput}
            placeholder="SEARCH USERS..."
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
          />
          <Search size={20} style={{ position: 'absolute', right: '20px', color: '#94a3b8' }} />
        </div>
      </div>

      {/* TABLE */}
      <div style={styles.tableContainer}>
        <table style={{ width: '100%', minWidth: isMobile ? '760px' : '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={styles.th}>NAME / USERNAME</th>
              <th style={styles.th}>CONTACT INFO</th>
              <th style={styles.th}>ROLE / GROUP</th>
              <th style={styles.th}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="4" style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>Loading users...</td></tr>
            ) : filteredUsers.length > 0 ? filteredUsers.map((u) => (
              <tr key={u.client_id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={styles.td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '50%', backgroundColor: '#1F3A5F', display: 'flex', justifyContent: 'center', alignItems: 'center', fontWeight: 'bold', color: '#fff', flexShrink: 0 }}>
                      {u.full_name ? u.full_name[0].toUpperCase() : 'U'}
                    </div>
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '14px' }}>{u.full_name}</div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>{u.username || 'No Username'}</div>
                    </div>
                  </div>
                </td>
                <td style={styles.td}>
                  <div style={{ fontSize: '13px' }}>{formatPhoneDisplay(u.phone_number)}</div>
                  <div style={{ fontSize: '11px', color: '#94a3b8' }}>{u.email_address || 'N/A'}</div>
                </td>
                <td style={styles.td}>
                  <span style={getRoleBadgeStyle(u.role)}>
                    {/* <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'currentColor', flexShrink: 0 }} /> */}
                    {u.role}
                  </span>
                  <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px' }}>{u.vehicle_group}</div>
                </td>
                <td style={styles.td}>
                  <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
                    <Eye size={18} color="#6366f1" style={{ cursor: 'pointer' }} onClick={() => handleView(u)} />
                    <Edit2 size={18} color="#f59e0b" style={{ cursor: 'pointer' }} onClick={() => handleEdit(u)} />
                    <Trash2 size={18} color="#ef4444" style={{ cursor: 'pointer' }} onClick={() => handleDelete(u.client_id)} />
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td colSpan="4" style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>No users found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* VIEW MODAL */}
      {showViewModal && selectedUser && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent}>
            <div style={styles.modalHeader}>
              <div style={styles.modalHeaderLeft}>
                <div style={styles.modalHeaderIcon}>
                  <User size={18} color="#4f63d2" />
                </div>
                <div>
                  <div style={styles.modalHeaderTitle}>User Details</div>
                  <div style={styles.modalHeaderSub}>Account information for this user</div>
                </div>
              </div>
              <button style={styles.modalCloseBtn} onClick={() => setShowViewModal(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.formRow}>
                <div style={styles.labelCol}>Full Name</div>
                <div style={styles.inputCol}>
                  <input readOnly value={selectedUser.full_name || 'N/A'} style={styles.input} />
                </div>
              </div>
              <div style={styles.formRow}>
                <div style={styles.labelCol}>Username</div>
                <div style={styles.inputCol}>
                  <input readOnly value={selectedUser.username || 'N/A'} style={styles.input} />
                </div>
              </div>
              <div style={styles.formRow}>
                <div style={styles.labelCol}>Phone Number</div>
                <div style={styles.inputCol}>
                  <input readOnly value={formatPhoneDisplay(selectedUser.phone_number)} style={styles.input} />
                </div>
              </div>
              <div style={styles.formRow}>
                <div style={styles.labelCol}>Email</div>
                <div style={styles.inputCol}>
                  <input readOnly value={selectedUser.email_address || 'N/A'} style={styles.input} />
                </div>
              </div>
              <div style={styles.formRow}>
                <div style={styles.labelCol}>Role</div>
                <div style={styles.inputCol}>
                  <input readOnly value={selectedUser.role || 'N/A'} style={styles.input} />
                </div>
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.btnCancel} onClick={() => setShowViewModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {showModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent}>

            {/* Header */}
            <div style={styles.modalHeader}>
              <div style={styles.modalHeaderLeft}>
                <div style={styles.modalHeaderIcon}>
                  <UserPlus size={18} color="#4f63d2" />
                </div>
                <div>
                  <div style={styles.modalHeaderTitle}>
                    {isEditing ? 'Edit User' : 'Create User'}
                  </div>
                  <div style={styles.modalHeaderSub}>
                    {isEditing
                      ? 'Update login credentials for this user'
                      : 'Set up login access for a new admin or client'}
                  </div>
                </div>
              </div>
              <button style={styles.modalCloseBtn} onClick={closeFormModal}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'contents' }}>
              <div style={styles.modalBody}>

                {/* ── Section 1: Account ── */}
                <div style={styles.sectionLabel}>Account</div>
                <div style={styles.formGrid2}>
                  {/* Full Name */}
                  <div style={styles.fieldGroup}>
                    <label style={styles.fieldLabel}>Full Name *</label>
                    <div style={styles.inputWrap}>
                      <span style={styles.inputIcon}><User size={14} /></span>
                      <input
                        name="fullName"
                        value={formData.fullName}
                        onChange={handleInputChange}
                        placeholder=" "
                        required
                        style={styles.inputStyled}
                      />
                    </div>
                  </div>
                  {/* Username */}
                  <div style={styles.fieldGroup}>
                    <label style={styles.fieldLabel}>Username *</label>
                    <div style={styles.inputWrap}>
                      <span style={styles.inputIcon}><UserCircle size={14} /></span>
                      <input
                        name="username"
                        value={formData.username}
                        onChange={handleInputChange}
                        placeholder=" "
                        required
                        style={styles.inputStyled}
                      />
                    </div>
                  </div>
                </div>

                {/* Role toggle */}
                <div style={{ marginTop: '14px' }}>
                  <div style={styles.fieldGroup}>
                    <label style={styles.fieldLabel}>Role *</label>
                    <div style={styles.roleToggle}>
                      <button
                        type="button"
                        style={styles.roleBtn(formData.role === 'User', false)}
                        onClick={() => setFormData({ ...formData, role: 'User' })}
                      >
                        <span style={styles.roleDot(false)} />
                        User
                      </button>
                      <button
                        type="button"
                        style={styles.roleBtn(formData.role === 'Admin', true)}
                        onClick={() => setFormData({ ...formData, role: 'Admin' })}
                      >
                        <span style={styles.roleDot(true)} />
                        Administrator
                      </button>
                    </div>
                  </div>
                </div>

                <div style={styles.sectionDivider} />

                {/* ── Section 2: Contact & Security ── */}
                <div style={styles.sectionLabel}>Contact &amp; Security</div>
                <div style={styles.formGrid2}>
                  {/* Phone */}
                  <div style={styles.fieldGroup}>
                    <label style={styles.fieldLabel}>Phone Number *</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <div ref={dialCodeRef} style={{ position: 'relative', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => setDialCodeOpen((prev) => !prev)}
                          style={{
                            height: '38px', padding: '0 10px',
                            border: '1px solid #e2e8f0', borderRadius: '8px',
                            backgroundColor: '#f8fafc',
                            fontSize: '13px', fontFamily: "'Inter', sans-serif",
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
                              style={{ margin: '8px', padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '13px', outline: 'none', boxSizing: 'border-box' }}
                            />
                            <div style={{ overflowY: 'auto', maxHeight: '220px', borderTop: '1px solid #f1f5f9' }}>
                              {filteredCountryCodes.length === 0 ? (
                                <div style={{ padding: '10px 14px', fontSize: '13px', color: '#94a3b8' }}>No matches</div>
                              ) : filteredCountryCodes.map((c) => (
                                <div
                                  key={c.iso}
                                  onClick={() => selectDialCode(c.dial)}
                                  style={{ padding: '8px 14px', fontSize: '13px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '10px', backgroundColor: c.dial === dialCode ? '#f1f5f9' : 'transparent' }}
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
                      <div style={{ ...styles.inputWrap, flex: 1 }}>
                        <span style={styles.inputIcon}><Phone size={14} /></span>
                        <input
                          name="phone"
                          value={formData.phone}
                          onChange={handleInputChange}
                          placeholder={`${phoneMaxLength} digits`}
                          required
                          inputMode="numeric"
                          maxLength={phoneMaxLength}
                          style={styles.inputStyled}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Email */}
                  <div style={styles.fieldGroup}>
                    <label style={styles.fieldLabel}>Email *</label>
                    <div style={styles.inputWrap}>
                      <span style={styles.inputIcon}><Mail size={14} /></span>
                      <input
                        name="email"
                        type="email"
                        value={formData.email}
                        onChange={handleInputChange}
                        placeholder=" "
                        required
                        style={styles.inputStyled}
                      />
                    </div>
                  </div>
                </div>

                {/* Change password toggle (edit mode only) */}
                {isEditing && (
                  <div style={{ marginTop: '14px' }}>
                    <label style={styles.checkboxRow}>
                      <input
                        type="checkbox"
                        checked={changePassword}
                        onChange={(e) => {
                          setChangePassword(e.target.checked);
                          if (!e.target.checked) {
                            setFormData(prev => ({ ...prev, password: '' }));
                            setShowPassword(false);
                          }
                        }}
                        style={styles.checkbox}
                      />
                      <span style={styles.checkboxLabel}>Update password</span>
                    </label>
                  </div>
                )}

                {/* Password field */}
                {(!isEditing || changePassword) && (
                  <div style={{ marginTop: '14px' }}>
                    <div style={styles.fieldGroup}>
                      <label style={styles.fieldLabel}>
                        {isEditing ? 'New Password *' : 'Password *'}
                      </label>
                      <div style={styles.inputWrap}>
                        <span style={styles.inputIcon}><Lock size={14} /></span>
                        <input
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          value={formData.password}
                          onChange={handleInputChange}
                          placeholder={isEditing ? 'Enter new password' : 'Create a password'}
                          required={!isEditing || changePassword}
                          style={{ ...styles.inputStyled, paddingRight: '36px' }}
                        />
                        <button
                          type="button"
                          style={styles.pwEye}
                          onClick={() => setShowPassword(prev => !prev)}
                          aria-label="Toggle password visibility"
                        >
                          {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      {/* Password strength */}
                      {formData.password && (
                        <div style={styles.pwStrengthWrap}>
                          {[1, 2, 3, 4].map((i) => (
                            <div key={i} style={styles.pwBar(i <= pwStrength.score, pwStrength.color)} />
                          ))}
                          <span style={{ ...styles.pwLabel, color: pwStrength.color }}>
                            {pwStrength.label}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

              </div>

              {/* Footer */}
              <div style={styles.modalFooter}>
                <button type="button" style={styles.btnCancel} onClick={closeFormModal}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{ ...styles.btnCreate, opacity: saving ? 0.65 : 1, cursor: saving ? 'not-allowed' : 'pointer' }}
                >
                  <UserPlus size={15} />
                  {saving ? 'Saving...' : isEditing ? 'Update User' : 'Create Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM */}
      {deleteTargetId && (
        <div style={styles.notificationOverlay} onClick={closeDeleteModal}>
          <div style={styles.notificationBox} onClick={(e) => e.stopPropagation()}>
            <div style={styles.notificationHeader}>
              <span style={styles.notificationTitle}>Confirm Delete</span>
              <button onClick={closeDeleteModal} style={styles.notificationClose}><X size={18} /></button>
            </div>
            <div style={styles.notificationBody}>
              Are you sure you want to delete this user? This action cannot be undone.
            </div>
            <div style={styles.notificationFooter}>
              <button type="button" style={styles.btnWhite} onClick={closeDeleteModal}>Cancel</button>
              <button type="button" style={{ ...styles.btnPrimary, backgroundColor: '#dc2626' }} onClick={confirmDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
