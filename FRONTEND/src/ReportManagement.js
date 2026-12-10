import React, { useState, useEffect } from 'react';
import {
  FileText, Download, X, ChevronRight,
  Car, User, MapPin, Wifi, BarChart2,
  Star, Search, Calendar
} from 'lucide-react';
import useViewport from './useViewport';

const BASE = process.env.REACT_APP_API_BASE_URL;

// ─── Design tokens (matches new App.js shell) ─────────────────────────────────
const C = {
  navy900: '#14233A',
  navy700: '#1F3A5F',
  navy500: '#3D5A80',
  sky100:  '#EEF3FA',
  canvas:  '#F7F8FA',
  ink:     '#1B2430',
  inkMuted:'#6B7686',
  line:    '#E4E7EC',
  white:   '#FFFFFF',
  amber:   '#F0A33C',
  green:   '#1E9E6B',
  red:     '#DC4C4C',
};

const inputStyle = {
  width: '100%', height: '40px', padding: '0 12px',
  border: `1px solid #D1D5DB`, borderRadius: '8px',
  fontSize: '14px', color: C.ink, backgroundColor: C.white,
  boxSizing: 'border-box', outline: 'none',
  fontFamily: "'Inter', system-ui, sans-serif",
};
const labelStyle = { fontSize: '12px', fontWeight: '600', color: C.inkMuted, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px', display: 'block' };
const fieldWrap = { marginBottom: '18px' };
const optionRowStyle = { display: 'flex', alignItems: 'center', padding: '9px 12px', fontSize: '14px', color: C.ink, cursor: 'pointer', borderBottom: `1px solid ${C.line}` };

// ─── Report catalogue ─────────────────────────────────────────────────────────
const REPORTS = [
  {
    id: 'vehicle-halt',
    icon: <Car size={22} color={C.navy700} />,
    color: '#EEF3FA',
    iconBg: '#D6E4F7',
    badge: 'Generate Report',
    badgeType: 'generate',
    title: 'Vehicle Halt Report',
    description: 'Captures all stoppages of a vehicle over a selected duration along with the GPS location of each halt.',
    fields: ['vehicle', 'dateRange'],
  },
  {
    id: 'driver-trip',
    icon: <User size={22} color="#6D4C9E" />,
    color: '#F5F0FC',
    iconBg: '#EAE0F9',
    badge: 'Generate Report',
    badgeType: 'generate',
    title: 'Driver Trip Report',
    description: 'Captures all runs by a driver from point A to point B, including incident count and distance travelled.',
    fields: ['driver', 'dateRange'],
  },
  {
    id: 'vehicle-trip',
    icon: <MapPin size={22} color="#1E9E6B" />,
    color: '#EDF8F4',
    iconBg: '#C8EDDF',
    badge: 'Generate Report',
    badgeType: 'generate',
    title: 'Vehicle Trip Report',
    description: 'Captures all runs of a vehicle from point A to point B, including incident count and distance travelled.',
    fields: ['vehicle', 'dateRange'],
  },
  {
    id: 'route-deviation',
    icon: <Search size={22} color="#D97706" />,
    color: '#FFFBEB',
    iconBg: '#FEF3C7',
    badge: 'Generate Report',
    badgeType: 'generate',
    title: 'Route Deviation Report',
    description: 'Every route deviation alert for a vehicle — how many times it deviated, when, where, how far off route, and whether it’s been resolved.',
    fields: ['vehicle', 'dateRange'],
  },
  {
    id: 'offline-vehicles',
    icon: <Wifi size={22} color={C.red} />,
    color: '#FEF2F2',
    iconBg: '#FECACA',
    badge: 'Download Now',
    badgeType: 'download',
    title: 'Offline Vehicles',
    description: 'Lists all vehicles that have been offline since the number of days you specify.',
    fields: ['offlineDays'],
  },
  {
    id: 'vehicle-analytics',
    icon: <BarChart2 size={22} color="#0891B2" />,
    color: '#ECFEFF',
    iconBg: '#CFFAFE',
    badge: 'Download Now',
    badgeType: 'download',
    title: 'Vehicle Analytics Report',
    description: 'Shows overall vehicle activity including distance, idle time, utilisation, and speed trends for the selected period.',
    fields: ['vehicle', 'dateRange'],
  },
  {
    id: 'driver-scorecard',
    icon: <Star size={22} color="#D97706" />,
    color: '#FFFBEB',
    iconBg: '#FEF3C7',
    badge: 'Generate Report',
    badgeType: 'generate',
    title: 'Driver Scorecard',
    description: 'Safety score per driver from collected alarms, including route deviations, overspeeding, geofence, SOS, DMS, and harsh-driving events relative to distance driven.',
    fields: ['driver', 'dateRange'],
  },
];

// ─── Pill badge ───────────────────────────────────────────────────────────────
function Badge({ type }) {
  const isDownload = type === 'download';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '5px',
      fontSize: '11px', fontWeight: '700', letterSpacing: '0.03em',
      padding: '3px 10px', borderRadius: '20px',
      backgroundColor: isDownload ? '#FEF3C7' : '#EEF3FA',
      color: isDownload ? '#B45309' : C.navy700,
    }}>
      {isDownload ? <Download size={11} /> : <FileText size={11} />}
      {isDownload ? 'Download' : 'Generate'}
    </span>
  );
}

// ─── Modal ────────────────────────────────────────────────────────────────────
function ReportModal({ report, onClose, userData }) {
  const { isMobile } = useViewport();
  const today = new Date().toISOString().split('T')[0];
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];

  const [form, setForm] = useState({
    vehicle: [], driver: [], dateFrom: weekAgo, dateTo: today,
    offlineDays: '3',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const getHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      'x-client-id': String(userData?.client_id || userData?.id || ''),
      'x-role': (userData?.role || '').toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  };

  useEffect(() => {
    if (!report.fields.includes('driver')) return;
    let cancelled = false;
    fetch(`${BASE}/api/drivers`, { headers: getHeaders() })  //drivers//
      .then(res => res.ok ? res.json() : [])
      .then(data => { if (!cancelled) setDrivers(Array.isArray(data) ? data : []); })
      .catch(() => { if (!cancelled) setDrivers([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.id]);

  useEffect(() => {
    if (!report.fields.includes('vehicle')) return;
    let cancelled = false;
    fetch(`${BASE}/api/vehicles`, { headers: getHeaders() })
      .then(res => res.ok ? res.json() : [])
      .then(data => { if (!cancelled) setVehicles(Array.isArray(data) ? data : []); })
      .catch(() => { if (!cancelled) setVehicles([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.id]);

  const handleGenerate = async () => {
    setError('');
    // Basic validation (vehicle/driver have no check here — an empty
    // selection means "All", which is a valid choice, not a missing one)

    try {
      setLoading(true);
      const selectedVehicles = form.vehicle.join(',');
      const selectedDrivers = form.driver.join(',');
      const payload = {
        reportId: report.id,
        ...form,
        vehicle: selectedVehicles,
        vehicles: selectedVehicles,
        vehicleIds: form.vehicle,
        selectedVehicles: form.vehicle,
        driver: selectedDrivers,
      };
      const res = await fetch(`${BASE}/api/reports/generate`, {
        method: 'POST', headers: getHeaders(), body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.message || 'Failed to generate report. Please try again.');
        return;
      }

      // If server returns a file blob, trigger download; otherwise show success
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/csv') || contentType.includes('application/') || contentType.includes('octet')) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `${report.id}-report.csv`; a.click();
        URL.revokeObjectURL(url);
      }
      onClose();
    } catch (e) {
      setError('Network error. Could not reach the server.');
    } finally {
      setLoading(false);
    }
  };

  // Renders a checklist dropdown: an "All" toggle plus one checkbox per item.
  // An empty `selected` array means "All" — supports single, multi, or all.
  const renderMultiSelect = (label, items, selected, onChange, loadingText) => (
    <div style={fieldWrap}>
      <label style={labelStyle}>{label}</label>
      <div style={{ border: '1px solid #D1D5DB', borderRadius: '8px', maxHeight: '176px', overflowY: 'auto', backgroundColor: C.white }}>
        <label style={{ ...optionRowStyle, fontWeight: '600' }}>
          <input type="checkbox" checked={selected.length === 0} onChange={() => onChange([])} style={{ marginRight: '9px' }} />
          All
        </label>
        {items.length === 0 && (
          <div style={{ padding: '9px 12px', fontSize: '13px', color: C.inkMuted }}>{loadingText}</div>
        )}
        {items.map(name => (
          <label key={name} style={{ ...optionRowStyle, borderBottom: 'none' }}>
            <input
              type="checkbox"
              checked={selected.includes(name)}
              onChange={() => onChange(selected.includes(name) ? selected.filter(v => v !== name) : [...selected, name])}
              style={{ marginRight: '9px' }}
            />
            {name}
          </label>
        ))}
      </div>
    </div>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(20,35,58,0.55)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000, padding: '20px', backdropFilter: 'blur(2px)' }} onClick={onClose}>
      <div style={{ backgroundColor: C.white, borderRadius: '16px', width: '100%', maxWidth: '520px', boxShadow: '0 24px 48px rgba(20,35,58,0.18)', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        {/* Modal header */}
        <div style={{ padding: '20px 24px', borderBottom: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: report.iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {report.icon}
            </div>
            <div>
              <div style={{ fontWeight: '700', fontSize: '16px', color: C.ink }}>{report.title}</div>
              <div style={{ fontSize: '13px', color: C.inkMuted, marginTop: '2px' }}>{report.description}</div>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.inkMuted, padding: '4px', borderRadius: '6px', display: 'flex', marginLeft: '12px', flexShrink: 0 }}><X size={18} /></button>
        </div>

        {/* Modal body */}
        <div style={{ padding: '24px' }}>
          {report.fields.includes('vehicle') && renderMultiSelect(
            'Vehicle',
            vehicles.map(v => v.registration_no),
            form.vehicle,
            (val) => set('vehicle', val),
            vehicles.length ? '' : 'Loading vehicles...'
          )}
          {report.fields.includes('driver') && renderMultiSelect(
            'Driver',
            drivers.map(d => d.driver_name),
            form.driver,
            (val) => set('driver', val),
            drivers.length ? '' : 'Loading drivers...'
          )}
          {report.fields.includes('offlineDays') && (
            <div style={fieldWrap}>
              <label style={labelStyle}>Offline Since (days)</label>
              <input style={inputStyle} type="number" min="1" max="365" value={form.offlineDays} onChange={e => set('offlineDays', e.target.value)} />
            </div>
          )}
          {report.fields.includes('dateRange') && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '18px' }}>
              <div>
                <label style={labelStyle}>From Date</label>
                <input style={inputStyle} type="date" value={form.dateFrom} max={form.dateTo} onChange={e => set('dateFrom', e.target.value)} />
              </div>
              <div>
                <label style={labelStyle}>To Date</label>
                <input style={inputStyle} type="date" value={form.dateTo} min={form.dateFrom} max={today} onChange={e => set('dateTo', e.target.value)} />
              </div>
            </div>
          )}

          {error && (
            <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '8px', padding: '10px 14px', fontSize: '13px', color: C.red, marginBottom: '16px' }}>
              {error}
            </div>
          )}

        </div>

        {/* Modal footer */}
        <div style={{ padding: '16px 24px', borderTop: `1px solid ${C.line}`, display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
          <button onClick={onClose} style={{ padding: '9px 20px', borderRadius: '9px', border: `1px solid ${C.line}`, backgroundColor: C.white, color: C.inkMuted, fontSize: '14px', fontWeight: '600', cursor: 'pointer', fontFamily: "'Inter', system-ui, sans-serif" }}>
            Cancel
          </button>
          <button
            onClick={handleGenerate}
            disabled={loading}
            style={{ padding: '9px 22px', borderRadius: '9px', border: 'none', backgroundColor: loading ? '#9AB0C8' : C.navy700, color: C.white, fontSize: '14px', fontWeight: '600', cursor: loading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '7px', fontFamily: "'Inter', system-ui, sans-serif", transition: 'background-color 0.15s ease' }}
          >
            {report.badgeType === 'download' ? <Download size={15} /> : <FileText size={15} />}
            {loading ? 'Processing...' : (report.badgeType === 'download' ? 'Download Now' : 'Generate Report')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function ReportManagement({ userData }) {
  const { isMobile, isTablet } = useViewport();
  const [activeModal, setActiveModal] = useState(null);
  const [search, setSearch] = useState('');

  const generate = REPORTS.filter(r => r.badgeType === 'generate');
  const download = REPORTS.filter(r => r.badgeType === 'download');

  const filtered = q => q.filter(r =>
    r.title.toLowerCase().includes(search.toLowerCase()) ||
    r.description.toLowerCase().includes(search.toLowerCase())
  );

  const openReport = report => setActiveModal(report);

  const cols = isMobile ? 1 : isTablet ? 2 : 3;

  const s = {
    page: { padding: isMobile ? '20px 16px' : '30px 32px', backgroundColor: '#F7F8FA', minHeight: '100%', overflowY: 'auto', scrollbarWidth: 'none', fontFamily: "'Inter', system-ui, sans-serif", boxSizing: 'border-box' },
    header: { marginBottom: '28px' },
    title: { fontSize: isMobile ? '22px' : '26px', fontWeight: '800', color: '#14233A', margin: 0, letterSpacing: '-0.02em' },
    subtitle: { fontSize: '14px', color: '#6B7686', marginTop: '4px' },
    searchWrap: { position: 'relative', maxWidth: '380px', marginBottom: '32px' },
    searchInput: { width: '100%', height: '40px', paddingLeft: '38px', paddingRight: '14px', border: '1px solid #E4E7EC', borderRadius: '10px', fontSize: '14px', color: '#1B2430', backgroundColor: '#FFFFFF', outline: 'none', boxSizing: 'border-box', fontFamily: "'Inter', system-ui, sans-serif" },
    sectionLabel: { fontSize: '11px', fontWeight: '700', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#6B7686', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' },
    sectionLine: { flex: 1, height: '1px', backgroundColor: '#E4E7EC' },
    grid: { display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: '16px', marginBottom: '36px' },
    card: {
      backgroundColor: '#FFFFFF', borderRadius: '14px',
      border: '1px solid #E4E7EC',
      padding: '22px',
      cursor: 'pointer',
      transition: 'box-shadow 0.18s ease, transform 0.18s ease',
      display: 'flex', flexDirection: 'column', gap: '14px',
    },
    cardTop: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' },
    iconBox: (bg) => ({ width: '42px', height: '42px', borderRadius: '10px', backgroundColor: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }),
    cardTitle: { fontSize: '15px', fontWeight: '700', color: '#1B2430', lineHeight: 1.3 },
    cardDesc: { fontSize: '13px', color: '#6B7686', lineHeight: 1.6, flexGrow: 1 },
    cardFooter: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    actionBtn: (type) => ({
      display: 'inline-flex', alignItems: 'center', gap: '6px',
      fontSize: '13px', fontWeight: '600',
      padding: '7px 14px', borderRadius: '8px', border: 'none', cursor: 'pointer',
      fontFamily: "'Inter', system-ui, sans-serif",
      backgroundColor: type === 'download' ? '#FEF3C7' : '#EEF3FA',
      color: type === 'download' ? '#B45309' : '#1F3A5F',
      transition: 'background-color 0.15s ease',
    }),
  };

  const cardHoverIn  = e => { e.currentTarget.style.boxShadow = '0 8px 24px rgba(20,35,58,0.1)'; e.currentTarget.style.transform = 'translateY(-2px)'; };
  const cardHoverOut = e => { e.currentTarget.style.boxShadow = 'none'; e.currentTarget.style.transform = 'translateY(0)'; };

  const SectionHeading = ({ label }) => (
    <div style={s.sectionLabel}>
      {label}
      <div style={s.sectionLine} />
    </div>
  );

  const Card = ({ r }) => (
    <div style={s.card} onClick={() => openReport(r)} onMouseEnter={cardHoverIn} onMouseLeave={cardHoverOut}>
      <div style={s.cardTop}>
        <div style={s.iconBox(r.iconBg)}>{r.icon}</div>
        <Badge type={r.badgeType} />
      </div>
      <div style={s.cardTitle}>{r.title}</div>
      <div style={s.cardDesc}>{r.description}</div>
      <div style={s.cardFooter}>
        <button style={s.actionBtn(r.badgeType)} onClick={e => { e.stopPropagation(); openReport(r); }}>
          {r.badgeType === 'download' ? <Download size={14} /> : <FileText size={14} />}
          {r.badgeType === 'download' ? 'Download Now' : 'Generate Report'}
        </button>
        <ChevronRight size={16} color="#6B7686" />
      </div>
    </div>
  );

  const filteredGenerate = filtered(generate);
  const filteredDownload = filtered(download);
  const noResults = filteredGenerate.length === 0 && filteredDownload.length === 0;

  return (
    <div style={s.page}>
      {/* Header */}
      <div style={s.header}>
        <h2 style={s.title}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
            <FileText size={26} color="#1F3A5F" />
            Reports
          </span>
        </h2>
        <p style={s.subtitle}>Generate and download fleet reports. Use filters to narrow down by vehicle, driver, or date range.</p>
      </div>

      {/* Search */}
      <div style={s.searchWrap}>
        <Search size={16} style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: '#6B7686', pointerEvents: 'none' }} />
        <input style={s.searchInput} placeholder="Search reports…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {noResults && (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: '#6B7686', fontSize: '14px' }}>
          No reports match "<strong>{search}</strong>".
        </div>
      )}

      {/* Generate Reports section */}
      {filteredGenerate.length > 0 && (
        <>
          <SectionHeading label="Generate Reports" />
          <div style={s.grid}>
            {filteredGenerate.map(r => <Card key={r.id} r={r} />)}
          </div>
        </>
      )}

      {/* Download Now section */}
      {filteredDownload.length > 0 && (
        <>
          <SectionHeading label="Download Now" />
          <div style={s.grid}>
            {filteredDownload.map(r => <Card key={r.id} r={r} />)}
          </div>
        </>
      )}

      {/* Modal */}
      {activeModal && (
        <ReportModal
          report={activeModal}
          onClose={() => setActiveModal(null)}
          userData={userData}
        />
      )}
    </div>
  );
}
