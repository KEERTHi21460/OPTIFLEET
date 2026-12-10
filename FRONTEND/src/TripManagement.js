import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import axios from 'axios';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { io } from 'socket.io-client';
import {
  MapPin, Plus, Trash2, X, Search, Eye, Navigation,
  AlertTriangle, Bell, CheckCheck, Clock, Route, Shield,
  Minimize2, RefreshCw, Inbox,
  Pencil, StopCircle
} from 'lucide-react';
import AppNotification from './components/AppNotification';
import useViewport from './useViewport';

const BASE       = process.env.REACT_APP_API_BASE_URL;
const API_BASE   = `${BASE}/api/trips`;
const SOCKET_URL = BASE;
const ALERTS_API = `${BASE}/api/trips/alerts`;
const MANAGEMENT_FONT = "'Inter', sans-serif";
// ─── Stop colours ────────────────────────────────────────────────────────────
const STOP_COLOR = '#f97316'; // orange

function makeStopIcon(index) {
  return L.divIcon({
    className: '',
    html: `<div style="
      width:28px;height:28px;border-radius:50%;
      background:${STOP_COLOR};border:3px solid #fff;
      box-shadow:0 2px 8px rgba(0,0,0,0.35);
      display:flex;align-items:center;justify-content:center;
      font-size:12px;font-weight:900;color:#fff;
      font-family:'Inter',sans-serif;
    ">${index}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

// ─── NotificationCenter ───────────────────────────────────────────────────────
function NotificationCenter({ onClose, onCountChange, getHeaders }) {
  const [alerts, setAlerts]                   = useState([]);
  const [unresolvedCount, setUnresolvedCount] = useState(0);
  const [filter, setFilter]                   = useState('unresolved');
  const [loading, setLoading]                 = useState(false);
  const [selected, setSelected]               = useState(new Set());
  const [page, setPage]                       = useState(1);
  const [totalCount, setTotalCount]           = useState(0);
  const [search, setSearch]                   = useState('');
  const limit = 10;

  const fetchAlerts = useCallback(async () => {
    try {
      const requestConfig = { headers: getHeaders() };
      const resolved = filter === 'unresolved' ? 'false' : undefined;
      const offset   = (page - 1) * limit;
      const url      = resolved
        ? `${ALERTS_API}?resolved=${resolved}&limit=${limit}&offset=${offset}`
        : `${ALERTS_API}?limit=${limit}&offset=${offset}`;
      const [alertsRes, countRes] = await Promise.all([
        axios.get(url, requestConfig),
        axios.get(`${ALERTS_API}/count`, requestConfig)
      ]);
      setAlerts(alertsRes.data.alerts || []);
      setTotalCount(alertsRes.data.total || (alertsRes.data.alerts || []).length);
      setUnresolvedCount(countRes.data.count || 0);
      if (onCountChange) onCountChange(countRes.data.count || 0);
    } catch (err) { console.error('Failed to fetch alerts', err); }
  }, [filter, getHeaders, page, onCountChange]);

  useEffect(() => { fetchAlerts(); }, [fetchAlerts]);
  useEffect(() => {
    const socket = io(SOCKET_URL);
    socket.on('trip:alert', () => fetchAlerts());
    return () => socket.disconnect();
  }, [fetchAlerts]);

  const handleResolve    = async (id) => { try { await axios.patch(`${ALERTS_API}/${id}/resolve`, null, { headers: getHeaders() }); fetchAlerts(); } catch (err) { console.error(err); } };
  const handleResolveAll = async () => { setLoading(true); try { await axios.patch(`${ALERTS_API}/resolve-all`, null, { headers: getHeaders() }); fetchAlerts(); } catch (err) { console.error(err); } finally { setLoading(false); } };
  const handleDelete     = async (id) => { try { await axios.delete(`${ALERTS_API}/${id}`, { headers: getHeaders() }); fetchAlerts(); } catch (err) { console.error(err); } };
  const handleDeleteSelected  = async () => { if (!selected.size) return; try { await Promise.all([...selected].map(id => axios.delete(`${ALERTS_API}/${id}`, { headers: getHeaders() }))); setSelected(new Set()); fetchAlerts(); } catch (err) { console.error(err); } };
  const handleResolveSelected = async () => { if (!selected.size) return; try { await Promise.all([...selected].map(id => axios.patch(`${ALERTS_API}/${id}/resolve`, null, { headers: getHeaders() }))); setSelected(new Set()); fetchAlerts(); } catch (err) { console.error(err); } };

  const toggleSelect    = (id) => setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleSelectAll = () => selected.size === filteredAlerts.length ? setSelected(new Set()) : setSelected(new Set(filteredAlerts.map(a => a.id)));
  const formatTime      = (ts) => ts ? new Date(ts).toLocaleString('en-IN', { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
  const getAlertMeta    = (type) => type === 'ROUTE_DEVIATION'
    ? { icon: <Route size={13}/>, label: 'Route Deviation', bg: '#fef3c7', border: '#f59e0b', color: '#92400e' }
    : { icon: <Shield size={13}/>, label: 'Geofence Exit',   bg: '#fee2e2', border: '#ef4444', color: '#991b1b' };

  const totalPages     = Math.max(1, Math.ceil(totalCount / limit));
  const filteredAlerts = search ? alerts.filter(a => (a.vehicle_id||'').toLowerCase().includes(search.toLowerCase()) || (a.description||'').toLowerCase().includes(search.toLowerCase()) || (a.driver_name||'').toLowerCase().includes(search.toLowerCase())) : alerts;

  return (
    <div style={{ position:'fixed', inset:0, zIndex:2000, backgroundColor:'rgba(15,23,42,0.6)', backdropFilter:'blur(4px)', display:'flex', flexDirection:'column' }}>
      <div style={{ backgroundColor:'#1F3A5F', padding:'0 32px', display:'flex', alignItems:'center', gap:'0', borderBottom:'1px solid rgba(255,255,255,0.1)', flexShrink:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:'12px', padding:'16px 0', marginRight:'36px' }}>
          <Bell size={20} color="#fff"/>
          <span style={{ color:'#fff', fontWeight:'800', fontSize:'16px' }}>Notification Center</span>
        </div>
        <div style={{ padding:'18px 22px', color:'#fff', fontWeight:'700', fontSize:'13px', display:'flex', alignItems:'center', gap:'7px', borderBottom:'3px solid #60a5fa' }}>
          <Inbox size={14}/> Inbox
        </div>
        <div style={{ flex:1 }}/>
        <div style={{ display:'flex', alignItems:'center', gap:'10px' }}>
          {unresolvedCount > 0 && <button onClick={handleResolveAll} disabled={loading} style={{ backgroundColor:'#2563eb', color:'#fff', border:'none', borderRadius:'8px', padding:'8px 18px', cursor:'pointer', fontWeight:'700', fontSize:'12px' }}>✓ Resolve All</button>}
          <button onClick={onClose} style={{ backgroundColor:'rgba(255,255,255,0.12)', color:'#fff', border:'1px solid rgba(255,255,255,0.2)', borderRadius:'8px', padding:'8px 14px', cursor:'pointer', fontWeight:'700', fontSize:'12px', display:'flex', alignItems:'center', gap:'5px' }}>
            <Minimize2 size={13}/> Close
          </button>
        </div>
      </div>
      <div style={{ flex:1, backgroundColor:'#fff', display:'flex', flexDirection:'column', overflow:'hidden' }}>
        <div style={{ padding:'0 32px', display:'flex', alignItems:'center', borderBottom:'1px solid #e2e8f0', backgroundColor:'#fff', flexShrink:0 }}>
          <div style={{ display:'flex', marginRight:'auto' }}>
            {[{ key:'unresolved', label:'Unread' }, { key:'all', label:'All' }].map(t => (
              <button key={t.key} onClick={() => { setFilter(t.key); setPage(1); }} style={{ padding:'14px 22px', border:'none', cursor:'pointer', fontSize:'13px', fontWeight:filter===t.key?'800':'600', color:filter===t.key?'#1F3A5F':'#64748b', backgroundColor:'transparent', borderBottom:filter===t.key?'3px solid #1F3A5F':'3px solid transparent', transition:'all 0.15s' }}>
                {t.label}
                {t.key==='unresolved' && unresolvedCount>0 && <span style={{ marginLeft:'7px', backgroundColor:'#ef4444', color:'#fff', fontSize:'10px', fontWeight:'800', padding:'1px 7px', borderRadius:'10px' }}>{unresolvedCount}</span>}
              </button>
            ))}
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:'8px', padding:'10px 0' }}>
            {selected.size > 0 && (<>
              <button onClick={handleResolveSelected} style={{ border:'1px solid #bbf7d0', backgroundColor:'#f0fdf4', borderRadius:'7px', padding:'6px 12px', cursor:'pointer', color:'#15803d', fontWeight:'700', fontSize:'11px', display:'flex', alignItems:'center', gap:'4px' }}><CheckCheck size={13}/> Resolve ({selected.size})</button>
              <button onClick={handleDeleteSelected}  style={{ border:'1px solid #fecaca', backgroundColor:'#fef2f2', borderRadius:'7px', padding:'6px 12px', cursor:'pointer', color:'#dc2626', fontWeight:'700', fontSize:'11px', display:'flex', alignItems:'center', gap:'4px' }}><Trash2 size={13}/> Delete ({selected.size})</button>
            </>)}
            <button onClick={fetchAlerts} style={{ border:'1px solid #e2e8f0', backgroundColor:'#fff', borderRadius:'7px', padding:'7px 10px', cursor:'pointer', color:'#64748b', display:'flex', alignItems:'center' }}><RefreshCw size={14}/></button>
            <div style={{ position:'relative', display:'flex', alignItems:'center' }}>
              <Search size={14} style={{ position:'absolute', left:'9px', color:'#94a3b8', pointerEvents:'none' }}/>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search..." style={{ border:'1px solid #e2e8f0', borderRadius:'7px', padding:'7px 10px 7px 30px', fontSize:'12px', outline:'none', width:'210px', color:'#1F3A5F' }}/>
            </div>
          </div>
        </div>
        <div style={{ flex:1, overflowY:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <thead style={{ position:'sticky', top:0, backgroundColor:'#fff', zIndex:10, borderBottom:'2px solid #f1f5f9' }}>
              <tr>
                <th style={{ padding:'13px 20px', width:'36px' }}><input type="checkbox" checked={filteredAlerts.length>0 && selected.size===filteredAlerts.length} onChange={toggleSelectAll} style={{ cursor:'pointer', width:'14px', height:'14px' }}/></th>
                <th style={{ padding:'13px 15px', textAlign:'left', fontSize:'12px', fontWeight:'700', color:'#64748b' }}>Created time ↓</th>
                <th style={{ padding:'13px 15px', textAlign:'left', fontSize:'12px', fontWeight:'700', color:'#64748b' }}>Type</th>
                <th style={{ padding:'13px 15px', textAlign:'left', fontSize:'12px', fontWeight:'700', color:'#64748b' }}>Subject</th>
                <th style={{ padding:'13px 15px', textAlign:'left', fontSize:'12px', fontWeight:'700', color:'#64748b' }}>Message</th>
                <th style={{ padding:'13px 15px', textAlign:'left', fontSize:'12px', fontWeight:'700', color:'#64748b' }}>Status</th>
                <th style={{ padding:'13px 15px', width:'80px' }}></th>
              </tr>
            </thead>
            <tbody>
              {filteredAlerts.length === 0 ? (
                <tr><td colSpan={7} style={{ padding:'80px', textAlign:'center', color:'#94a3b8' }}>
                  <Shield size={36} style={{ opacity:0.3, display:'block', margin:'0 auto 12px' }}/>
                  <div style={{ fontWeight:'700', fontSize:'14px' }}>No notifications</div>
                  <div style={{ fontSize:'12px', marginTop:'4px' }}>All vehicles are on track</div>
                </td></tr>
              ) : filteredAlerts.map((alert, idx) => {
                const meta = getAlertMeta(alert.alert_type);
                const isSel = selected.has(alert.id);
                return (
                  <tr key={alert.id} style={{ borderBottom:'1px solid #f1f5f9', backgroundColor:isSel?'#eff6ff':(idx%2===0?'#fff':'#fafbfc') }}>
                    <td style={{ padding:'14px 20px' }}><input type="checkbox" checked={isSel} onChange={() => toggleSelect(alert.id)} style={{ cursor:'pointer', width:'14px', height:'14px' }}/></td>
                    <td style={{ padding:'14px 15px', fontSize:'13px', color:'#475569', whiteSpace:'nowrap' }}>{formatTime(alert.alerted_at)}</td>
                    <td style={{ padding:'14px 15px' }}><span style={{ display:'inline-flex', alignItems:'center', gap:'5px', backgroundColor:meta.bg, border:`1px solid ${meta.border}`, color:meta.color, padding:'4px 10px', borderRadius:'6px', fontSize:'11px', fontWeight:'700', whiteSpace:'nowrap' }}>{meta.icon} {meta.label}</span></td>
                    <td style={{ padding:'14px 15px', fontSize:'13px', color:'#1F3A5F', fontWeight:'600' }}>{alert.vehicle_id}{alert.driver_name && <span style={{ color:'#64748b', fontWeight:'500', marginLeft:'6px', fontSize:'12px' }}>· {alert.driver_name}</span>}</td>
                    <td style={{ padding:'14px 15px', fontSize:'12px', color:'#64748b', maxWidth:'340px' }}>{alert.description||'—'}{alert.geofence_name && <span style={{ marginLeft:'8px', color:'#94a3b8' }}>Zone: {alert.geofence_name}</span>}</td>
                    <td style={{ padding:'14px 15px' }}><span style={{ padding:'3px 10px', borderRadius:'20px', fontSize:'10px', fontWeight:'800', backgroundColor:alert.is_resolved?'#f0fdf4':'#fef2f2', color:alert.is_resolved?'#15803d':'#dc2626' }}>{alert.is_resolved?'RESOLVED':'ACTIVE'}</span></td>
                    <td style={{ padding:'14px 15px' }}>
                      <div style={{ display:'flex', gap:'6px', alignItems:'center' }}>
                        {!alert.is_resolved && <button onClick={() => handleResolve(alert.id)} style={{ backgroundColor:'transparent', border:'none', cursor:'pointer', color:'#94a3b8', padding:'4px', display:'flex', alignItems:'center' }}><CheckCheck size={16}/></button>}
                        <button onClick={() => handleDelete(alert.id)} style={{ backgroundColor:'transparent', border:'none', cursor:'pointer', color:'#94a3b8', padding:'4px', display:'flex', alignItems:'center' }}><Trash2 size={16}/></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ padding:'12px 32px', borderTop:'1px solid #e2e8f0', display:'flex', alignItems:'center', justifyContent:'flex-end', gap:'15px', backgroundColor:'#fff', flexShrink:0 }}>
          <div style={{ display:'flex', alignItems:'center', gap:'8px', fontSize:'13px', color:'#64748b' }}>Items per page:<span style={{ border:'1px solid #e2e8f0', borderRadius:'6px', padding:'4px 12px', fontSize:'13px', color:'#1F3A5F', fontWeight:'700' }}>{limit} ▾</span></div>
          <span style={{ fontSize:'13px', color:'#64748b' }}>{totalCount===0?'0':`${(page-1)*limit+1} – ${Math.min(page*limit,totalCount)}`} of {totalCount}</span>
          <div style={{ display:'flex', gap:'2px' }}>
            {[{label:'⟨⟨',action:()=>setPage(1),disabled:page===1},{label:'⟨',action:()=>setPage(p=>Math.max(1,p-1)),disabled:page===1},{label:'⟩',action:()=>setPage(p=>Math.min(totalPages,p+1)),disabled:page===totalPages},{label:'⟩⟩',action:()=>setPage(totalPages),disabled:page===totalPages}].map((btn,i)=>(
              <button key={i} onClick={btn.action} disabled={btn.disabled} style={{ border:'1px solid #e2e8f0', backgroundColor:'#fff', borderRadius:'5px', padding:'5px 10px', cursor:btn.disabled?'not-allowed':'pointer', color:btn.disabled?'#cbd5e1':'#475569', fontSize:'13px' }}>{btn.label}</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── BellDropdownPanel ────────────────────────────────────────────────────────
function BellDropdownPanel({ onCountChange, onOpenFullscreen, getHeaders }) {
  const { isMobile } = useViewport();
  const [alerts, setAlerts]                   = useState([]);
  const [unresolvedCount, setUnresolvedCount] = useState(0);
  const [filter, setFilter]                   = useState('unresolved');
  const [loading, setLoading]                 = useState(false);

  const fetchAlerts = useCallback(async () => {
    try {
      const requestConfig = { headers: getHeaders() };
      const resolved = filter === 'unresolved' ? 'false' : undefined;
      const url      = resolved ? `${ALERTS_API}?resolved=${resolved}&limit=20` : `${ALERTS_API}?limit=20`;
      const [alertsRes, countRes] = await Promise.all([axios.get(url, requestConfig), axios.get(`${ALERTS_API}/count`, requestConfig)]);
      setAlerts(alertsRes.data.alerts || []);
      setUnresolvedCount(countRes.data.count || 0);
      if (onCountChange) onCountChange(countRes.data.count || 0);
    } catch (err) { console.error(err); }
  }, [filter, getHeaders, onCountChange]);

  useEffect(() => { fetchAlerts(); }, [fetchAlerts]);
  useEffect(() => {
    const socket = io(SOCKET_URL);
    socket.on('trip:alert', () => fetchAlerts());
    return () => socket.disconnect();
  }, [fetchAlerts]);

  const handleResolve    = async (id) => { try { await axios.patch(`${ALERTS_API}/${id}/resolve`, null, { headers: getHeaders() }); fetchAlerts(); } catch (err) { console.error(err); } };
  const handleResolveAll = async () => { setLoading(true); try { await axios.patch(`${ALERTS_API}/resolve-all`, null, { headers: getHeaders() }); fetchAlerts(); } catch (err) { console.error(err); } finally { setLoading(false); } };
  const handleDelete     = async (id) => { try { await axios.delete(`${ALERTS_API}/${id}`, { headers: getHeaders() }); fetchAlerts(); } catch (err) { console.error(err); } };

  const formatTime      = (ts) => ts ? new Date(ts).toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }) : '—';
  const getAlertStyle   = (type) => type === 'ROUTE_DEVIATION'
    ? { bg:'#fef3c7', border:'#f59e0b', icon:<Route size={13}/>, color:'#92400e', label:'Route Deviation' }
    : { bg:'#fee2e2', border:'#ef4444', icon:<Shield size={13}/>, color:'#991b1b', label:'Geofence Exit' };

  return (
    <div style={{ backgroundColor:'#fff', borderRadius:'16px', overflow:'hidden', border:'1px solid #e2e8f0', width: isMobile ? 'calc(100vw - 32px)' : '420px', boxShadow:'0 20px 40px rgba(0,0,0,0.18)', display:'flex', flexDirection:'column', maxHeight: isMobile ? '70vh' : '520px' }}>
      <div style={{ padding:'14px 18px', background:'linear-gradient(135deg, #1F3A5F 0%, #2d5282 100%)', display:'flex', justifyContent:'space-between', alignItems:'center', flexShrink:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:'10px' }}>
          <div style={{ backgroundColor:'rgba(255,255,255,0.15)', borderRadius:'8px', padding:'6px', display:'flex' }}><Bell size={16} color="#fff"/></div>
          <div>
            <div style={{ color:'#fff', fontWeight:'800', fontSize:'14px' }}>Live Notifications</div>
            <div style={{ color:'rgba(255,255,255,0.6)', fontSize:'11px' }}>Route deviations & geofence exits</div>
          </div>
          {unresolvedCount > 0 && <span style={{ backgroundColor:'#ef4444', color:'#fff', borderRadius:'20px', padding:'2px 8px', fontSize:'10px', fontWeight:'800' }}>{unresolvedCount} ACTIVE</span>}
        </div>
        <button aria-label="Open notification center" title="Open notification center" onClick={onOpenFullscreen} style={{ backgroundColor:'rgba(255,255,255,0.15)', border:'1px solid rgba(255,255,255,0.25)', borderRadius:'7px', padding:'5px 9px', cursor:'pointer', color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'13px', fontWeight:'700' }}>
          <span style={{ fontSize:'16px', lineHeight:1 }}>⛶</span>
        </button>
      </div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'8px 14px', borderBottom:'1px solid #f1f5f9', flexShrink:0, backgroundColor:'#fafbfc' }}>
        <div style={{ display:'flex', gap:'4px' }}>
          {[{key:'unresolved',label:'Active'},{key:'all',label:'All'}].map(t=>(
            <button key={t.key} onClick={()=>setFilter(t.key)} style={{ padding:'5px 12px', borderRadius:'7px', border:'none', cursor:'pointer', fontSize:'11px', fontWeight:'700', backgroundColor:filter===t.key?'#1F3A5F':'transparent', color:filter===t.key?'#fff':'#64748b', transition:'all 0.15s' }}>{t.label}</button>
          ))}
        </div>
        <div style={{ display:'flex', gap:'6px' }}>
          {unresolvedCount>0 && <button onClick={handleResolveAll} disabled={loading} style={{ backgroundColor:'#f0fdf4', border:'1px solid #bbf7d0', color:'#15803d', borderRadius:'7px', padding:'5px 10px', cursor:'pointer', fontSize:'11px', fontWeight:'700', display:'flex', alignItems:'center', gap:'4px' }}><CheckCheck size={12}/> Resolve All</button>}
          <button onClick={fetchAlerts} style={{ backgroundColor:'#f1f5f9', border:'1px solid #e2e8f0', color:'#64748b', borderRadius:'7px', padding:'5px 8px', cursor:'pointer', display:'flex', alignItems:'center' }}><RefreshCw size={12}/></button>
        </div>
      </div>
      <div style={{ overflowY:'auto', flex:1 }}>
        {alerts.length === 0 ? (
          <div style={{ padding:'40px', textAlign:'center', color:'#94a3b8' }}>
            <Shield size={28} style={{ opacity:0.3, display:'block', margin:'0 auto 10px' }}/>
            <div style={{ fontWeight:'700', fontSize:'13px' }}>No alerts</div>
          </div>
        ) : alerts.map(alert => {
          const s = getAlertStyle(alert.alert_type);
          return (
            <div key={alert.id} style={{ display:'flex', alignItems:'flex-start', gap:'8px', padding:'10px 14px', borderBottom:'1px solid #f8fafc' }}>
              <div style={{ flexShrink:0, display:'inline-flex', alignItems:'center', justifyContent:'center', backgroundColor:s.bg, border:`1px solid ${s.border}`, color:s.color, padding:'5px 6px', borderRadius:'6px', marginTop:'1px' }}>{s.icon}</div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ display:'flex', alignItems:'center', gap:'6px', marginBottom:'2px' }}>
                  <span style={{ fontWeight:'700', fontSize:'12px', color:'#1F3A5F' }}>{alert.vehicle_id}</span>
                  <span style={{ fontSize:'10px', fontWeight:'700', color:s.color, backgroundColor:s.bg, border:`1px solid ${s.border}`, padding:'1px 6px', borderRadius:'4px' }}>{s.label}</span>
                </div>
                <div style={{ fontSize:'11px', color:'#64748b', marginBottom:'4px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{alert.description||'—'}</div>
                <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                  <span style={{ fontSize:'10px', color:'#94a3b8', display:'flex', alignItems:'center', gap:'3px' }}><Clock size={10}/> {formatTime(alert.alerted_at)}</span>
                  <span style={{ padding:'1px 7px', borderRadius:'10px', fontSize:'9px', fontWeight:'800', backgroundColor:alert.is_resolved?'#f0fdf4':'#fef2f2', color:alert.is_resolved?'#15803d':'#dc2626' }}>{alert.is_resolved?'RESOLVED':'ACTIVE'}</span>
                </div>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:'4px', flexShrink:0 }}>
                {!alert.is_resolved && <button onClick={()=>handleResolve(alert.id)} style={{ backgroundColor:'#f0fdf4', border:'1px solid #bbf7d0', borderRadius:'6px', padding:'4px 6px', cursor:'pointer', color:'#15803d', display:'flex', alignItems:'center' }}><CheckCheck size={12}/></button>}
                <button onClick={()=>handleDelete(alert.id)} style={{ backgroundColor:'#fef2f2', border:'1px solid #fecaca', borderRadius:'6px', padding:'4px 6px', cursor:'pointer', color:'#dc2626', display:'flex', alignItems:'center' }}><Trash2 size={12}/></button>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ padding:'10px 14px', borderTop:'1px solid #f1f5f9', textAlign:'center', backgroundColor:'#fafbfc', flexShrink:0 }}>
        <button onClick={onOpenFullscreen} style={{ backgroundColor:'transparent', border:'none', cursor:'pointer', color:'#3b82f6', fontWeight:'700', fontSize:'12px', display:'inline-flex', alignItems:'center', gap:'5px' }}>
           View all in Notification Center
        </button>
      </div>  
    </div>
  );
}

// ─── StopRow — single editable stop inside the form ──────────────────────────
function StopRow({ stop, index, onChange, onRemove, onPlaceSearch, placeResults, onSelectPlace, disabled }) {
  const [showDropdown, setShowDropdown] = useState(false);

  return (
    <div style={{ display:'flex', alignItems:'flex-start', gap:'8px', padding:'10px 12px', backgroundColor:'#fff', borderRadius:'10px', border:'1px solid #e8edf5', marginBottom:'8px', position:'relative' }}>
      {/* Number badge */}
      <div style={{ width:'24px', height:'24px', borderRadius:'50%', backgroundColor:STOP_COLOR, color:'#fff', fontWeight:'900', fontSize:'12px', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, marginTop:'6px' }}>
        {index + 1}
      </div>

      <div style={{ flex:1, display:'grid', gridTemplateColumns:'1fr 1fr', gap:'8px' }}>
        {/* Place name search */}
        <div style={{ gridColumn:'1 / -1', position:'relative' }}>
          <input
            style={{ width:'100%', padding:'8px 10px', borderRadius:'8px', border:'1px solid #e2e8f0', fontSize:'12px', color:'#1F3A5F', outline:'none', boxSizing:'border-box' }}
            placeholder="Stop name or search place…"
            value={stop.stop_name}
            disabled={disabled}
            onChange={e => {
              onChange(index, 'stop_name', e.target.value);
              onPlaceSearch(index, e.target.value);
              setShowDropdown(true);
            }}
            onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
          />
          {showDropdown && placeResults.length > 0 && (
            <div style={{ position:'absolute', top:'100%', left:0, width:'100%', backgroundColor:'#fff', border:'1px solid #e2e8f0', borderRadius:'8px', zIndex:200, boxShadow:'0 10px 30px rgba(0,0,0,0.12)', maxHeight:'140px', overflowY:'auto' }}>
              {placeResults.map((p, i) => (
                <div key={i}
                  style={{ padding:'9px 12px', cursor:'pointer', fontSize:'12px', color:'#1F3A5F', borderBottom:'1px solid #f8fafc' }}
                  onMouseDown={() => { onSelectPlace(index, p); setShowDropdown(false); }}
                >
                  {p.displayName}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Lat / Lng — shown as readonly filled-in coords */}
        <div>
          <div style={{ fontSize:'10px', fontWeight:'700', color:'#94a3b8', marginBottom:'3px' }}>LAT</div>
          <input
            style={{ width:'100%', padding:'7px 10px', borderRadius:'8px', border:'1px solid #e2e8f0', fontSize:'12px', color:'#64748b', outline:'none', boxSizing:'border-box', backgroundColor:'#f8fafc' }}
            placeholder="—"
            value={stop.lat !== '' ? stop.lat : ''}
            readOnly
          />
        </div>
        <div>
          <div style={{ fontSize:'10px', fontWeight:'700', color:'#94a3b8', marginBottom:'3px' }}>LNG</div>
          <input
            style={{ width:'100%', padding:'7px 10px', borderRadius:'8px', border:'1px solid #e2e8f0', fontSize:'12px', color:'#64748b', outline:'none', boxSizing:'border-box', backgroundColor:'#f8fafc' }}
            placeholder="—"
            value={stop.lng !== '' ? stop.lng : ''}
            readOnly
          />
        </div>

        {/* Estimated arrival */}
        <div style={{ gridColumn:'1 / -1' }}>
          <div style={{ fontSize:'10px', fontWeight:'700', color:'#94a3b8', marginBottom:'3px' }}>EST. ARRIVAL (optional)</div>
          <input
            type="datetime-local"
            style={{ width:'100%', padding:'7px 10px', borderRadius:'8px', border:'1px solid #e2e8f0', fontSize:'12px', color:'#1F3A5F', outline:'none', boxSizing:'border-box' }}
            value={stop.estimated_arrival || ''}
            disabled={disabled}
            onChange={e => onChange(index, 'estimated_arrival', e.target.value)}
          />
        </div>
      </div>

      {!disabled && (
        <button type="button" onClick={() => onRemove(index)} style={{ backgroundColor:'transparent', border:'none', cursor:'pointer', color:'#ef4444', padding:'4px', marginTop:'4px', flexShrink:0, display:'flex', alignItems:'center' }}>
          <Trash2 size={15}/>
        </button>
      )}
    </div>
  );
}

// ─── Main TripManagement ──────────────────────────────────────────────────────
export default function TripManagement({ userData }) {
  const { isMobile, isTablet } = useViewport();
  const [trips, setTrips]                     = useState([]);
  const [globalSearch, setGlobalSearch]       = useState('');
  const [statusFilter, setStatusFilter]       = useState('All');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter]     = useState('');
  const [modalMode, setModalMode]             = useState(null);
  const [loading, setLoading]                 = useState(false);
  const [notification, setNotification]       = useState(null);
  const [deleteTripId, setDeleteTripId]       = useState(null);
  const [cancelTarget, setCancelTarget]       = useState(null);
  const [cancelReason, setCancelReason]       = useState('');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const [showAlerts, setShowAlerts]           = useState(false);
  const [showFullscreen, setShowFullscreen]   = useState(false);
  const [unresolvedCount, setUnresolvedCount] = useState(0);

  const [deviationInfo, setDeviationInfo]     = useState(null);
  const [liveSpeed, setLiveSpeed]             = useState(null);
  const [liveTripStatus, setLiveTripStatus]   = useState(null);
  const [liveDistanceKm, setLiveDistanceKm]   = useState(null);
  const [liveLocationReceived, setLiveLocationReceived] = useState(false);

  const hasUserContext = Boolean(userData?.client_id || userData?.id) && Boolean(userData?.role);
  const getHeaders = useCallback(() => {
    const token = localStorage.getItem('token');
    return {
      'x-client-id': String(userData?.client_id || userData?.id || ''),
      'x-role': (userData?.role || '').toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  }, [userData]);

  // ── Map click state ───────────────────────────────────────────────────────
  // phase: 'start' | 'stop' | 'end' | 'done'
  const [mapClickPhase, setMapClickPhase]     = useState('start');
  const mapClickPhaseRef                      = useRef('start');
  const clickMarkersRef                       = useRef({ start: null, end: null });
  // ─────────────────────────────────────────────────────────────────────────

  // ── Stops state ──────────────────────────────────────────────────────────
  const [stops, setStops]                     = useState([]);           // [{stop_name, lat, lng, estimated_arrival, stop_order}]
  const [stopPlaceResults, setStopPlaceResults] = useState([]);         // [{displayName, lat, lng}]  per-index results
  const stopMarkersRef                        = useRef([]);              // leaflet markers
  const placeSearchTimer                      = useRef(null);
  const stopSearchTimers                      = useRef({});
  // ─────────────────────────────────────────────────────────────────────────

  const mapContainerRef    = useRef(null);
  const mapInstance        = useRef(null);
  const activeLayers       = useRef([]);
  const socketRef          = useRef(null);
  const vehicleMarkerRef   = useRef(null);
  const pendingLiveLocationRef = useRef(null);
  const renderLiveLocationRef = useRef(null);
  const deviationMarkerRef = useRef(null);
  const matchedMarkerRef   = useRef(null);
  const deviationLineRef   = useRef(null);
  const bellDropdownRef    = useRef(null);
  const isManualModeRef    = useRef(false);

  const [results, setResults]           = useState({ vehicles: [], drivers: [], startPoints: [], endPoints: [] });
  const [tripVehicleOptions, setTripVehicleOptions] = useState([]);
  const [isManualMode, setIsManualMode] = useState(false);
  const [manualStart, setManualStart]   = useState('');
  const [manualEnd,   setManualEnd]     = useState('');
  const [formData, setFormData]         = useState({
    id: '', tripName: '', vehicleId: '', registrationNo: '', driverName: '',
    startPlace: '', endPlace: '', startLat: '', startLng: '', endLat: '', endLng: '',
    duration: '', distanceKm: '', status: 'Not Started',
    startDateTime: '' // NEW — backing field for the Start Date & Time input
  });
  const formDataRef = useRef(formData);

  const fetchAlertCount = useCallback(async () => {
    if (!hasUserContext) return;
    try { const res = await axios.get(`${ALERTS_API}/count`, { headers: getHeaders() }); setUnresolvedCount(res.data.count || 0); } catch (err) { console.error(err); }
  }, [getHeaders, hasUserContext]);

  const fetchTrips = useCallback(async () => {
    if (!hasUserContext) return;
    try { const res = await axios.get(API_BASE, { headers: getHeaders() }); setTrips(res.data); } catch (err) { console.error("Fetch error", err); }
  }, [getHeaders, hasUserContext]);

  const fetchTripVehicleOptions = useCallback(async () => {
    if (!hasUserContext) return;
    try {
      const res = await axios.get(`${API_BASE}/vehicles-dropdown`, { headers: getHeaders() });
      setTripVehicleOptions(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Vehicle dropdown fetch error", err);
    }
  }, [getHeaders, hasUserContext]);

  const showNotification = (message, type = 'error', mode = 'modal') => {
    setNotification({ message, type, mode });
  };

  useEffect(() => {
    fetchTrips(); fetchAlertCount(); fetchTripVehicleOptions();
    const socket = io(SOCKET_URL);
    socket.on('trip:alert', () => fetchAlertCount());
    socket.on('trip:completed', ({ trip }) => {
      fetchTrips();
      if (String(formDataRef.current?.id || '') === String(trip?.id || '')) {
        setFormData(prev => ({ ...prev, status: 'Completed' }));
        setLiveTripStatus('Completed');
      }
    });
    return () => socket.disconnect();
  }, [fetchTrips, fetchAlertCount, fetchTripVehicleOptions]);

  useEffect(() => {
    const handle = (e) => { if (bellDropdownRef.current && !bellDropdownRef.current.contains(e.target)) setShowAlerts(false); };
    if (showAlerts) document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [showAlerts]);

  const getDateBoundary = useCallback((dateValue, endOfDay = false) => {
    if (!dateValue) return null;
    return new Date(`${dateValue}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`).getTime();
  }, []);

  const downloadBlob = (blob, filename) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const escapeCsvCell = (value) => {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  const buildCsv = (headers, rows) => [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  const formatReportDateTime = (value) => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-IN');
  };

  // NEW — converts a Date/ISO string into the "YYYY-MM-DDTHH:mm" format that
  // <input type="datetime-local"> requires, using local time (not UTC).
  const toDateTimeInputValue = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const isPastDateTimeInputValue = (value) => {
    const selected = new Date(value);
    if (Number.isNaN(selected.getTime())) return false;
    const now = new Date();
    now.setSeconds(0, 0);
    return selected < now;
  };

  const parseDurationHours = (duration) => {
    if (!duration) return null;
    if (typeof duration === 'number') return duration / 60;

    const text = String(duration).trim().toLowerCase();
    const hms = text.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
    if (hms) {
      const hours = Number(hms[1]);
      const minutes = Number(hms[2]);
      const seconds = Number(hms[3] || 0);
      return hours + minutes / 60 + seconds / 3600;
    }

    const dayMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:d|day|days)/);
    const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)/);
    const minuteMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)/);
    const totalHours =
      (dayMatch ? Number(dayMatch[1]) * 24 : 0) +
      (hourMatch ? Number(hourMatch[1]) : 0) +
      (minuteMatch ? Number(minuteMatch[1]) / 60 : 0);

    return totalHours > 0 ? totalHours : null;
  };

  const getTripSpeedStats = async (trip) => {
    if (!trip.vehicle_id || !trip.start_date || !trip.end_date) {
      return { averageSpeed: '', maxSpeed: '' };
    }
    if (!hasUserContext) return { averageSpeed: '', maxSpeed: '' };

    try {
      const res = await axios.get(`${API_BASE}/tracking/${encodeURIComponent(trip.vehicle_id)}/history`, {
        params: { limit: 10000 },
        headers: getHeaders(),
      });
      const startMs = new Date(trip.start_date).getTime();
      const endMs = new Date(trip.end_date).getTime();
      const speeds = (Array.isArray(res.data) ? res.data : [])
        .filter((point) => {
          const pointMs = new Date(point.created_at).getTime();
          return pointMs >= startMs && pointMs <= endMs;
        })
        .map((point) => Number(point.speed))
        .filter((speed) => Number.isFinite(speed));

      if (!speeds.length) return { averageSpeed: '', maxSpeed: '' };

      const averageSpeed = speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
      const maxSpeed = Math.max(...speeds);
      return {
        averageSpeed: averageSpeed.toFixed(2),
        maxSpeed: maxSpeed.toFixed(2),
      };
    } catch (err) {
      console.error(`Failed to fetch speed history for ${trip.vehicle_id}`, err);
      return { averageSpeed: '', maxSpeed: '' };
    }
  };

  const getFallbackAverageSpeed = (trip) => {
    const distance = Number(trip.distance_km);
    const durationHours = parseDurationHours(trip.duration);
    if (!Number.isFinite(distance) || !durationHours) return '';
    return (distance / durationHours).toFixed(2);
  };

  const filteredTrips = useMemo(() => trips.filter(t => {
    const s = globalSearch.toLowerCase();
    const matchText   = (t.trip_name||'').toLowerCase().includes(s) || (t.vehicle_id||'').toLowerCase().includes(s) || (t.driver_name||'').toLowerCase().includes(s);
    const matchStatus = statusFilter === 'All' || t.status === statusFilter;
    const tripDate    = new Date(t.start_date).getTime();
    const afterStart  = startDateFilter ? tripDate >= getDateBoundary(startDateFilter) : true;
    const beforeEnd   = endDateFilter   ? tripDate <= getDateBoundary(endDateFilter, true) : true;
    return matchText && matchStatus && afterStart && beforeEnd;
  }), [trips, globalSearch, statusFilter, startDateFilter, endDateFilter, getDateBoundary]);

  // ── Stop markers on map ───────────────────────────────────────────────────
  const clearStopMarkers = useCallback(() => {
    if (mapInstance.current) {
      stopMarkersRef.current.forEach(m => { try { mapInstance.current.removeLayer(m); } catch (_) {} });
    }
    stopMarkersRef.current = [];
  }, []);

  const drawStopMarkers = useCallback((stopsArr) => {
    if (!mapInstance.current) return;
    clearStopMarkers();
    stopsArr.forEach((s, i) => {
      if (!s.lat || !s.lng) return;
      const m = L.marker([parseFloat(s.lat), parseFloat(s.lng)], { icon: makeStopIcon(i + 1) })
        .addTo(mapInstance.current)
        .bindTooltip(
          `<b>Stop ${i + 1}</b><br/>${s.stop_name || ''}${s.estimated_arrival ? `<br/>ETA: ${new Date(s.estimated_arrival).toLocaleString('en-IN')}` : ''}`,
          { direction: 'top', offset: [0, -14] }
        );
      stopMarkersRef.current.push(m);
    });
  }, [clearStopMarkers]);

  // Re-draw stop markers whenever stops change (and map is live)
  useEffect(() => {
    if (mapInstance.current) drawStopMarkers(stops);
  }, [stops, drawStopMarkers]);
  // ─────────────────────────────────────────────────────────────────────────

  const clearRouteLayers = useCallback(() => {
    if (mapInstance.current) {
      activeLayers.current.forEach(layer => { try { mapInstance.current.removeLayer(layer); } catch (_) {} });
    }
    activeLayers.current = [];
  }, []);

  const clearClickMarkers = useCallback(() => {
    if (mapInstance.current) {
      ['start', 'end'].forEach(slot => {
        if (clickMarkersRef.current[slot]) { try { mapInstance.current.removeLayer(clickMarkersRef.current[slot]); } catch (_) {} }
      });
    }
    clickMarkersRef.current = { start: null, end: null };
  }, []);

  const calculateAndDrawRoute = useCallback(async (sLat, sLng, eLat, eLng, stopsArr = []) => {
    const _sLat = parseFloat(sLat), _sLng = parseFloat(sLng);
    const _eLat = parseFloat(eLat), _eLng = parseFloat(eLng);
    if ([_sLat, _sLng, _eLat, _eLng].some(isNaN)) return;
    if (!mapInstance.current) return;
    try {
      // Build query params — send stops as JSON for the route (backend does multi-leg)
      const validStops = stopsArr.filter(s => s.lat !== '' && s.lng !== '');
      const params = {
        startLat: _sLat,
        startLng: _sLng,
        endLat: _eLat,
        endLng: _eLng,
      };
      validStops.forEach((s, i) => {
        params[`stopLat_${i}`] = parseFloat(s.lat);
        params[`stopLng_${i}`] = parseFloat(s.lng);
      });
      params.stopCount = validStops.length;
      const res = await axios.get(`${API_BASE}/osrm-route`, { params });
      if (res.data.polyline) {
        const { polyline, distance, duration } = res.data;
        setFormData(prev => ({ ...prev, distanceKm: distance, duration }));
        clearRouteLayers();
        clearClickMarkers();
        const latlngs = polyline.map(p => [p.lat, p.lng]);
        const line    = L.polyline(latlngs, { color: "#1F3A5F", weight: 6 }).addTo(mapInstance.current);
        const startM  = L.circleMarker([_sLat, _sLng], { color: 'green', radius: 8, fillOpacity: 1 }).addTo(mapInstance.current).bindTooltip("START POINT", { permanent: true });
        const endM    = L.circleMarker([_eLat, _eLng], { color: 'red', radius: 8, fillOpacity: 1 }).addTo(mapInstance.current).bindTooltip("DESTINATION", { permanent: true });
        activeLayers.current.push(line, startM, endM);
        mapInstance.current.fitBounds(line.getBounds(), { padding: [40, 40] });
        // Re-draw stop markers on top
        drawStopMarkers(stopsArr);
      }
    } catch (e) { console.error("Routing failed", e); }
  }, [clearClickMarkers, clearRouteLayers, drawStopMarkers]);

  useEffect(() => { isManualModeRef.current = isManualMode; }, [isManualMode]);
  useEffect(() => { formDataRef.current = formData; }, [formData]);

  const handleManualModeChange = (checked) => {
    setIsManualMode(checked); isManualModeRef.current = checked;
    if (checked) {
      setFormData(prev => ({
        ...prev,
        startPlace: '',
        endPlace: '',
      }));
      if (formData.startLat && formData.startLng) {
        setManualStart(`${formData.startLat}, ${formData.startLng}`);
      }
      if (formData.endLat && formData.endLng) {
        setManualEnd(`${formData.endLat}, ${formData.endLng}`);
      }
      return;
    }

    if (!checked && formData.startLat && formData.startLng && formData.endLat && formData.endLng) {
      setTimeout(() => calculateAndDrawRoute(formData.startLat, formData.startLng, formData.endLat, formData.endLng, stops), 0);
    }
  };

  useEffect(() => {
    if ((modalMode === 'add' || modalMode === 'edit') && formData.startLat && formData.startLng && formData.endLat && formData.endLng)
      calculateAndDrawRoute(formData.startLat, formData.startLng, formData.endLat, formData.endLng, stops);
  }, [formData.startLat, formData.startLng, formData.endLat, formData.endLng, calculateAndDrawRoute, modalMode]);

  const clearDeviationLayers = useCallback(() => {
    if (!mapInstance.current) return;
    [deviationMarkerRef, matchedMarkerRef, deviationLineRef].forEach(ref => {
      if (ref.current) { mapInstance.current.removeLayer(ref.current); ref.current = null; }
    });
  }, []);

  const drawDeviationOnMap = useCallback((deviation) => {
    if (!mapInstance.current || !deviation) return;
    clearDeviationLayers();
    const { rawLat, rawLng, matchedLat, matchedLng, deviationMeters } = deviation;
    deviationMarkerRef.current = L.circleMarker([rawLat, rawLng], { color:'#ef4444', fillColor:'#ef4444', fillOpacity:0.85, radius:12, weight:3 })
      .addTo(mapInstance.current).bindTooltip(`⚠️ Vehicle Position<br/>Off-route: <b>${parseFloat(deviationMeters).toFixed(0)}m</b>`, { permanent:false, direction:'top' });
    matchedMarkerRef.current = L.circleMarker([matchedLat, matchedLng], { color:'#3b82f6', fillColor:'#93c5fd', fillOpacity:0.9, radius:8, weight:2 })
      .addTo(mapInstance.current).bindTooltip('📍 Nearest route point', { permanent:false, direction:'top' });
    deviationLineRef.current = L.polyline([[rawLat, rawLng],[matchedLat, matchedLng]], { color:'#ef4444', weight:2, dashArray:'6 6', opacity:0.7 }).addTo(mapInstance.current);
  }, [clearDeviationLayers]);

  useEffect(() => {
    if (modalMode !== 'view' || !formData.registrationNo) return;
    setDeviationInfo(null); setLiveSpeed(null); setLiveTripStatus(formData.status || null);
    setLiveLocationReceived(false);
    let active = true;

    const renderLiveLocation = (data) => {
      pendingLiveLocationRef.current = data;
      const lat = Number(data?.lat);
      const lng = Number(data?.lng);
      if (data?.lat == null || data?.lng == null
        || !Number.isFinite(lat) || !Number.isFinite(lng)
        || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;

      setLiveLocationReceived(true);
      const { speed, deviation, distanceTraveledKm } = data;
      const tripStatus = data.tripLifecycleStatus || data.trip_status || data.tripStatus;
      setLiveSpeed(speed);
      setLiveTripStatus(tripStatus);
      if (distanceTraveledKm !== undefined && distanceTraveledKm !== null) setLiveDistanceKm(distanceTraveledKm);

      if (!mapInstance.current) return;

      const isDeviated = deviation != null && deviation.deviationMeters !== undefined;
      const tooltipHtml = `🚗 ${formData.registrationNo}<br/>Speed: ${speed} km/h<br/>Status: ${tripStatus||'N/A'}<br/>` +
        (isDeviated && deviation?.deviationMeters ? `<span style="color:#ef4444">⚠️ OFF ROUTE — ${parseFloat(deviation.deviationMeters).toFixed(0)}m</span>` : `<span style="color:#22c55e">✅ On Route</span>`);
      if (vehicleMarkerRef.current) {
        vehicleMarkerRef.current.setLatLng([lat, lng]);
        vehicleMarkerRef.current.setStyle({ color:isDeviated?'#ef4444':'#1F3A5F', fillColor:isDeviated?'#fca5a5':'#3b82f6' }).setTooltipContent(tooltipHtml);
      } else {
        vehicleMarkerRef.current = L.circleMarker([lat, lng], { color:'#1F3A5F', fillColor:'#3b82f6', fillOpacity:1, radius:10 })
          .addTo(mapInstance.current).bindTooltip(tooltipHtml, { permanent:true });
      }
      if (isDeviated) { setDeviationInfo(deviation); drawDeviationOnMap(deviation); }
      else { setDeviationInfo(null); clearDeviationLayers(); }
      mapInstance.current.setView([lat, lng], 14);
    };

    renderLiveLocationRef.current = renderLiveLocation;
    pendingLiveLocationRef.current = null;
    const socket = io(SOCKET_URL); socketRef.current = socket;
    socket.on(`vehicle:${formData.registrationNo}`, renderLiveLocation);
    axios.get(`${API_BASE}/tracking/${encodeURIComponent(formData.registrationNo)}`, { headers: getHeaders() })
      .then((response) => {
        if (active) renderLiveLocation(response.data);
      })
      .catch((error) => {
        if (active && error.response?.status !== 404) {
          console.error(`Failed to load latest location for ${formData.registrationNo}`, error);
        }
      });

    return () => {
      active = false;
      socket.disconnect(); socketRef.current = null;
      if (vehicleMarkerRef.current && mapInstance.current) { mapInstance.current.removeLayer(vehicleMarkerRef.current); vehicleMarkerRef.current = null; }
      pendingLiveLocationRef.current = null;
      if (renderLiveLocationRef.current === renderLiveLocation) renderLiveLocationRef.current = null;
      clearDeviationLayers();
    };
  }, [modalMode, formData.registrationNo, formData.status, drawDeviationOnMap, clearDeviationLayers, getHeaders]);

  // ── Map init ──────────────────────────────────────────────────────────────
  useEffect(() => {
    let initTimeout;
    if (modalMode && mapContainerRef.current) {
      initTimeout = setTimeout(() => {
        if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; }
        mapInstance.current = L.map(mapContainerRef.current).setView([20.59, 78.96], 5);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(mapInstance.current);
        mapInstance.current.invalidateSize();
        if (modalMode === 'view' && pendingLiveLocationRef.current) {
          renderLiveLocationRef.current?.(pendingLiveLocationRef.current);
        }

        if (modalMode === 'add' || modalMode === 'edit') {
          mapInstance.current.on('click', async (e) => {
            const { lat, lng } = e.latlng;
            const phase = mapClickPhaseRef.current;
            const currentStatus = formDataRef.current?.status;

            if (phase === 'start') {
              // Clear everything
              clearRouteLayers(); clearClickMarkers(); clearStopMarkers();
              const marker = L.circleMarker([lat, lng], { color:'#22c55e', fillColor:'#22c55e', fillOpacity:0.9, radius:10, weight:3 })
                .addTo(mapInstance.current).bindTooltip('📍 Start', { permanent:true, direction:'top', offset:[0,-10] });
              clickMarkersRef.current['start'] = marker;

              let placeName = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
              try {
                const geoRes = await axios.get('https://nominatim.openstreetmap.org/reverse', { params:{ lat, lon:lng, format:'json' } });
                if (geoRes.data?.display_name) placeName = geoRes.data.display_name;
              } catch (_) {}

              setFormData(prev => ({ ...prev, startPlace:placeName, startLat:lat, startLng:lng, endPlace:'', endLat:'', endLng:'', distanceKm:'', duration:'' }));
              setStops([]);
              mapClickPhaseRef.current = 'end';
              setMapClickPhase('end');

            } else if (phase === 'stop') {
  if (String(currentStatus || '').trim().toLowerCase() === 'cancelled') return;
  let placeName = `Stop ${stops.length + 1}`;
  try {
    const geoRes = await axios.get('https://nominatim.openstreetmap.org/reverse', { params:{ lat, lon:lng, format:'json' } });
    if (geoRes.data?.display_name) placeName = geoRes.data.display_name.split(',').slice(0,3).join(',');
  } catch (_) {}

  setStops(prev => {
    const updated = [...prev, { stop_name: placeName, lat, lng, estimated_arrival: '', stop_order: prev.length + 1 }];
    drawStopMarkers(updated);
    const fd = formDataRef.current;
    if (fd.startLat && fd.startLng && fd.endLat && fd.endLng) {
      calculateAndDrawRoute(fd.startLat, fd.startLng, fd.endLat, fd.endLng, updated);
    }
    return updated;
  });

            } else if (phase === 'end') {
              // Remove old end marker
              if (clickMarkersRef.current['end']) { try { mapInstance.current.removeLayer(clickMarkersRef.current['end']); } catch (_) {} clickMarkersRef.current['end'] = null; }

              let placeName = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
              try {
                const geoRes = await axios.get('https://nominatim.openstreetmap.org/reverse', { params:{ lat, lon:lng, format:'json' }, headers:{ 'User-Agent':'FleetManagementApp/1.0' } });
                if (geoRes.data?.display_name) placeName = geoRes.data.display_name;
              } catch (_) {}

              setFormData(prev => {
                const updated = { ...prev, endPlace:placeName, endLat:lat, endLng:lng };
                calculateAndDrawRoute(updated.startLat, updated.startLng, lat, lng, stops);
                return updated;
              });
              mapClickPhaseRef.current = 'done';
              setMapClickPhase('done');
              setTimeout(() => { mapClickPhaseRef.current = 'start'; setMapClickPhase('start'); }, 3000);
            }
          });
        }
      }, 400);
    }
    return () => clearTimeout(initTimeout);
  }, [modalMode, calculateAndDrawRoute, clearClickMarkers, clearRouteLayers, clearStopMarkers, drawStopMarkers]);

  // ── Stop helpers ──────────────────────────────────────────────────────────
  const addEmptyStop = () => {
    setStops(prev => [...prev, { stop_name: '', lat: '', lng: '', estimated_arrival: '', stop_order: prev.length + 1 }]);
  };

  const updateStop = (index, field, value) => {
    setStops(prev => {
      const updated = prev.map((s, i) => i === index ? { ...s, [field]: value } : s);
      if (field === 'lat' || field === 'lng') drawStopMarkers(updated);
      return updated;
    });
  };

  const removeStop = (index) => {
    setStops(prev => {
      const updated = prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, stop_order: i + 1 }));
      drawStopMarkers(updated);
      // Re-route if we have full coords
      if (formData.startLat && formData.startLng && formData.endLat && formData.endLng)
        calculateAndDrawRoute(formData.startLat, formData.startLng, formData.endLat, formData.endLng, updated);
      return updated;
    });
  };

  const handleStopPlaceSearch = (index, query) => {
    if (query.length < 3) return;
    clearTimeout(stopSearchTimers.current[index]);
    stopSearchTimers.current[index] = setTimeout(async () => {
      try {
        const res = await axios.get(`${API_BASE}/geocode?q=${query}`);
        setStopPlaceResults(prev => { const n = [...prev]; n[index] = res.data; return n; });
      } catch (err) { console.error(err); }
    }, 600);
  };

  const handleSelectStopPlace = (index, place) => {
    setStops(prev => {
      const updated = prev.map((s, i) => i === index ? { ...s, stop_name: place.displayName.split(',').slice(0,3).join(','), lat: place.lat, lng: place.lng } : s);
      drawStopMarkers(updated);
      if (formData.startLat && formData.startLng && formData.endLat && formData.endLng)
        calculateAndDrawRoute(formData.startLat, formData.startLng, formData.endLat, formData.endLng, updated);
      return updated;
    });
    setStopPlaceResults(prev => { const n = [...prev]; n[index] = []; return n; });
  };
  // ─────────────────────────────────────────────────────────────────────────

  const handleLiveSearch = async (type, query) => {
    if (query.length < 1 && type !== 'drivers') { setResults(p => ({ ...p, [type]: [] })); return; }
    if ((type === 'vehicles' || type === 'drivers') && !hasUserContext) return;
    let url = `${API_BASE}/search/${type}?q=${query}`;
    if (type === 'drivers' && formData.registrationNo) url += `&vehicleId=${formData.registrationNo}`;
    const config = (type === 'vehicles' || type === 'drivers') ? { headers: getHeaders() } : undefined;
    const res = await axios.get(url, config);
    setResults(prev => ({ ...prev, [type]: res.data }));
  };

  const handleTripVehicleChange = (registrationNo) => {
    const selected = tripVehicleOptions.find(v => String(v.registration_no) === String(registrationNo));
    setFormData(prev => ({
      ...prev,
      vehicleId: selected?.registration_no || '',
      registrationNo: selected?.registration_no || '',
      driverName: selected?.driver_name || '',
    }));
    setResults(prev => ({ ...prev, vehicles: [], drivers: [] }));
  };

  const handlePlaceSearch = (type, query) => {
    if (query.length < 3) return;
    clearTimeout(placeSearchTimer.current);
    placeSearchTimer.current = setTimeout(async () => {
      try { const res = await axios.get(`${API_BASE}/geocode?q=${query}`); setResults(prev => ({ ...prev, [type]: res.data })); } catch (err) { console.error(err); }
    }, 800);
  };

  const handleRoutePlaceInputChange = (point, value) => {
    const resultKey = point === 'start' ? 'startPoints' : 'endPoints';

    setFormData(prev => point === 'start'
      ? { ...prev, startPlace:value, startLat:'', startLng:'', distanceKm:'', duration:'' }
      : { ...prev, endPlace:value, endLat:'', endLng:'', distanceKm:'', duration:'' }
    );
    clearRouteLayers();
    clearClickMarkers();

    if (value.trim().length >= 3) {
      handlePlaceSearch(resultKey, value);
    } else {
      setResults(prev => ({ ...prev, [resultKey]: [] }));
    }
  };

  const handleDelete = (id) => {
    setDeleteTripId(id);
  };

  const confirmDeleteTrip = async () => {
    if (!deleteTripId) return;
    try {
      await axios.delete(`${API_BASE}/${deleteTripId}`, { headers: getHeaders() });
      fetchTrips();
      if (modalMode) closeModal();
      setDeleteTripId(null);
      showNotification('Trip deleted successfully.', 'success', 'toast');
    } catch (err) {
      showNotification(err.response?.data?.message || "Delete failed");
    }
  };

  const openCancelTrip = (trip) => {
    setCancelTarget(trip);
    setCancelReason('');
    setShowCancelConfirm(false);
  };

  const closeCancelTrip = () => {
    setCancelTarget(null);
    setCancelReason('');
    setShowCancelConfirm(false);
  };

  const requestCancelConfirmation = () => {
    if (!cancelReason.trim()) {
      showNotification('Please enter a reason for cancelling this trip.');
      return;
    }
    setShowCancelConfirm(true);
  };

  const confirmCancelTrip = async () => {
    if (!cancelTarget) return;
    try {
      await axios.patch(`${API_BASE}/${cancelTarget.id}/status`, {
        status: 'Cancelled',
        cancellationReason: cancelReason.trim()
      }, { headers: getHeaders() });
      fetchTrips();
      if (modalMode) closeModal();
      closeCancelTrip();
      showNotification('Trip cancelled successfully.', 'success', 'toast');
    } catch (err) {
      showNotification(err.response?.data?.message || 'Unable to cancel trip.');
    }
  };

  const resetClickState = () => {
    mapClickPhaseRef.current = 'start';
    setMapClickPhase('start');
    clearClickMarkers();
  };

  const parseManualCoordinatePair = (value) => {
    const parts = String(value || '').trim().split(',').map(s => s.trim());
    if (parts.length !== 2) return null;

    const lat = parseFloat(parts[0]);
    const lng = parseFloat(parts[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return { lat, lng };
  };

  const formatManualCoordinatePair = (lat, lng) =>
    `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;

  const isCoordinatePlace = (value) =>
    /^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(String(value || '').trim());

  const openModal = (mode, t = null) => {
    if (mode === 'edit' && isCancelledStatus(t?.status)) {
      showNotification('Cancelled trips cannot be edited.');
      return;
    }

    fetchTripVehicleOptions();
    setModalMode(mode); setIsManualMode(false);
    setDeviationInfo(null); setLiveSpeed(null); setLiveTripStatus(t?.status || null); setLiveLocationReceived(false);
    setLiveDistanceKm(t ? (Number(t.distance_traveled_km) || 0) : null);
    vehicleMarkerRef.current = null;
    pendingLiveLocationRef.current = null;
    resetClickState();
    [deviationMarkerRef, matchedMarkerRef, deviationLineRef].forEach(ref => { if (ref.current && mapInstance.current) mapInstance.current.removeLayer(ref.current); ref.current = null; });
    clearRouteLayers();
    setStops([]);

    if (t) {
      let existingStartLat = t.start_lat || '', existingStartLng = t.start_lng || '';
      let existingEndLat = t.end_lat || '', existingEndLng = t.end_lng || '';
      if (t.custom_polyline) {
        try {
          const poly = typeof t.custom_polyline === 'string' ? JSON.parse(t.custom_polyline) : t.custom_polyline;
          if (poly?.length > 0 && (!existingStartLat || !existingStartLng || !existingEndLat || !existingEndLng)) {
            existingStartLat = poly[0].lat; existingStartLng = poly[0].lng;
            existingEndLat = poly[poly.length-1].lat; existingEndLng = poly[poly.length-1].lng;
          }
        } catch (e) {}
      }
      const isManual = (
        isCoordinatePlace(t.start_place) &&
        isCoordinatePlace(t.end_place)
      ) || (!t.start_place && !t.end_place && (existingStartLat || existingEndLat));

      setFormData({
        id:t.id, tripName:t.trip_name, vehicleId:t.vehicle_id, registrationNo:t.vehicle_id,
        driverName:t.driver_name, startPlace:isManual ? '' : t.start_place||'', endPlace:isManual ? '' : t.end_place||'',
        startLat:existingStartLat, startLng:existingStartLng, endLat:existingEndLat, endLng:existingEndLng,
        duration:t.duration||'', distanceKm:t.distance_km||'', status:t.status,
        startDateTime: toDateTimeInputValue(t.start_date) // NEW — pre-fill from saved trip
      });

      // Load existing stops
      const existingStops = (t.stops || []).map((s, i) => ({
        stop_name:         s.stop_name,
        lat:               parseFloat(s.lat),
        lng:               parseFloat(s.lng),
        estimated_arrival: s.estimated_arrival ? s.estimated_arrival.slice(0,16) : '',
        stop_order:        s.stop_order || i + 1,
      }));
      setStops(existingStops);

      setIsManualMode(!!isManual);
      setManualStart(existingStartLat && existingStartLng ? `${existingStartLat}, ${existingStartLng}` : '');
      setManualEnd(existingEndLat && existingEndLng ? `${existingEndLat}, ${existingEndLng}` : '');

      if (t.custom_polyline?.length > 0) {
        setTimeout(() => {
          if (!mapInstance.current) return;
          clearRouteLayers(); clearClickMarkers();
          const polyline = typeof t.custom_polyline === 'string' ? JSON.parse(t.custom_polyline) : t.custom_polyline;
          const latlngs  = polyline.map(p => [p.lat, p.lng]);
          const line     = L.polyline(latlngs, { color:"#1F3A5F", weight:6 }).addTo(mapInstance.current);
          const startM   = L.circleMarker(latlngs[0], { color:'green', radius:8, fillOpacity:1 }).addTo(mapInstance.current).bindTooltip("START POINT", { permanent:true });
          const endM     = L.circleMarker(latlngs[latlngs.length-1], { color:'red', radius:8, fillOpacity:1 }).addTo(mapInstance.current).bindTooltip("DESTINATION", { permanent:true });
          activeLayers.current.push(line, startM, endM);
          const routeBounds = line.getBounds();
          if (modalMode === 'view' && vehicleMarkerRef.current) {
            routeBounds.extend(vehicleMarkerRef.current.getLatLng());
          }
          mapInstance.current.fitBounds(routeBounds, { padding:[40,40] });
          drawStopMarkers(existingStops);
        }, 600);
      }
    } else {
      const now = new Date();
      const ts  = now.getHours().toString().padStart(2,'0') + now.getMinutes().toString().padStart(2,'0') + now.getSeconds().toString().padStart(2,'0');
      setFormData({
        tripName:`TRIP-${now.toISOString().slice(0,10).replace(/-/g,'')}-${ts}`,
        vehicleId:'', registrationNo:'', driverName:'', startPlace:'', endPlace:'',
        startLat:'', startLng:'', endLat:'', endLng:'', duration:'', distanceKm:'', status:'Not Started',
        startDateTime: toDateTimeInputValue(now) // NEW — defaults to "now" for a new trip
      });
      setManualStart(''); setManualEnd('');
    }
  };

  const closeModal = () => {
    setModalMode(null); setDeviationInfo(null); setLiveSpeed(null); setLiveTripStatus(null); setLiveDistanceKm(null); setLiveLocationReceived(false);
    setManualStart(''); setManualEnd('');
    resetClickState();
    clearStopMarkers();
    setStops([]);
    [deviationMarkerRef, matchedMarkerRef, deviationLineRef].forEach(ref => { if (ref.current && mapInstance.current) mapInstance.current.removeLayer(ref.current); ref.current = null; });
    if (vehicleMarkerRef.current && mapInstance.current) { mapInstance.current.removeLayer(vehicleMarkerRef.current); vehicleMarkerRef.current = null; }
    pendingLiveLocationRef.current = null;
    if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; }
    activeLayers.current = [];
  };

  const exportDistanceReport = async () => {
    try {
      if (!startDateFilter || !endDateFilter) { showNotification("Please select From and To dates"); return; }
      if (getDateBoundary(startDateFilter) > getDateBoundary(endDateFilter, true)) {
        showNotification("From date cannot be after To date");
        return;
      }
      if (filteredTrips.length === 0) {
        showNotification("No trips found for selected dates");
        return;
      }

      setLoading(true);
      const statsByTrip = await Promise.all(filteredTrips.map(getTripSpeedStats));
      const reportRows = filteredTrips.map((trip, index) => {
        const stats = statsByTrip[index] || {};
        const fallbackAverageSpeed = getFallbackAverageSpeed(trip);
        return [
          formatReportDateTime(trip.start_date),
          trip.start_place || '',
          formatReportDateTime(trip.end_date),
          trip.end_place || '',
          trip.distance_km ? `${trip.distance_km} km` : '',
          stats.averageSpeed ? `${stats.averageSpeed} km/h` : (fallbackAverageSpeed ? `${fallbackAverageSpeed} km/h` : ''),
          stats.maxSpeed ? `${stats.maxSpeed} km/h` : '',
          trip.duration || '',
        ];
      });
      const headers = [
        'Start Time',
        'Start Address',
        'End Time',
        'End Address',
        'Total Distance',
        'Average Speed',
        'Max Speed',
        'Duration',
      ];
      const reportCsv = buildCsv(headers, reportRows);
      downloadBlob(
        new Blob([`\ufeff${reportCsv}`], { type: "text/csv;charset=utf-8;" }),
        `trip-report-${startDateFilter}-to-${endDateFilter}.csv`
      );
    } catch (error) {
      console.error("Export failed:", error);
      showNotification("Export failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault(); setLoading(true);
    try {
      let saveFormData = formData;
      let saveStartPlace = formData.startPlace;
      let saveEndPlace = formData.endPlace;

      if (isManualMode) {
        const startCoords = parseManualCoordinatePair(manualStart);
        const endCoords = parseManualCoordinatePair(manualEnd);

        if (!startCoords) {
          showNotification('Enter valid Start Lat, Lng');
          return;
        }
        if (!endCoords) {
          showNotification('Enter valid End Lat, Lng');
          return;
        }

        saveStartPlace = formatManualCoordinatePair(startCoords.lat, startCoords.lng);
        saveEndPlace = formatManualCoordinatePair(endCoords.lat, endCoords.lng);
        saveFormData = {
          ...formData,
          startPlace: '',
          endPlace: '',
          startLat: startCoords.lat,
          startLng: startCoords.lng,
          endLat: endCoords.lat,
          endLng: endCoords.lng,
        };
      }

      // NEW — use the user-selected Start Date & Time instead of always "now"
      const startDate = formData.startDateTime ? new Date(formData.startDateTime) : new Date();
      if (Number.isNaN(startDate.getTime())) {
        showNotification('Please enter a valid start date & time.');
        return;
      }
      if (isPastDateTimeInputValue(formData.startDateTime)) {
        showNotification('Start Date & Time cannot be in the past.');
        return;
      }
      const tomorrow = new Date(startDate);
      tomorrow.setDate(startDate.getDate() + 1);

      const validStops = stops.filter(s => s.lat !== '' && s.lng !== '');
      const payload = {
        ...saveFormData,
        vehicleId: saveFormData.registrationNo,
        userId: userData.id,
        startDate: startDate.toISOString(),
        endDate: tomorrow.toISOString(),
        routeId: "OTHERS",
        customStartPlace: saveStartPlace,
        customEndPlace: saveEndPlace,
        customStartLat: saveFormData.startLat,
        customStartLng: saveFormData.startLng,
        customEndLat: saveFormData.endLat,
        customEndLng: saveFormData.endLng,
        stops: validStops.map((s, i) => ({
          stop_name:         s.stop_name || `Stop ${i + 1}`,
          lat:               s.lat,
          lng:               s.lng,
          estimated_arrival: s.estimated_arrival || null,
          stop_order:        i + 1,
        })),
      };
      if (modalMode === 'add') await axios.post(`${API_BASE}/create`, payload, { headers: getHeaders() });
      else await axios.put(`${API_BASE}/${saveFormData.id}`, payload, { headers: getHeaders() });
      fetchTrips(); closeModal();
      showNotification('Trip saved successfully.', 'success', 'toast');
    } catch (err) { showNotification("Save failed: Ensure all fields are filled."); }
    finally { setLoading(false); }
  };

  const styles = {
    container:  { padding: isMobile ? '18px' : '30px', backgroundColor:'#f8fafc', height:'100%', overflowY:'auto', overflowX:'hidden', fontFamily: MANAGEMENT_FONT },
    modal:      { backgroundColor:'#fff', borderRadius: isMobile ? '18px' : '30px', width:'95%', height: isMobile ? '92vh' : '88vh', display:'flex', flexDirection: isTablet ? 'column' : 'row', overflow:'hidden', boxShadow:'0 25px 50px rgba(0,0,0,0.2)', fontFamily: MANAGEMENT_FONT },
    formPanel:  { flex:1, minHeight:0, padding: isMobile ? '22px' : '30px 40px', overflowY:'auto', borderRight: isTablet ? 'none' : '1px solid #eef2f6', position:'relative' },
    mapPanel:   { flex: isTablet ? '0 0 42vh' : 1.6, minHeight: isTablet ? '320px' : 0, backgroundColor:'#f1f5f9', position:'relative' },
    label:      { fontSize:'11px', fontWeight:'800', color:'#64748b', textTransform:'uppercase', marginBottom:'4px', display:'block' },
    btnPrimary: {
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
      fontSize: '13px',
      fontFamily: MANAGEMENT_FONT,
      height: '44px',
      boxSizing: 'border-box'
    },
    input:      { padding:'12px', borderRadius:'10px', border:'1px solid #e2e8f0', fontSize:'13px', color:'#1F3A5F', outline:'none', boxSizing:'border-box', fontFamily: MANAGEMENT_FONT },
    dropdown:   { position:'absolute', top:'100%', left:0, width:'100%', backgroundColor:'#fff', border:'1px solid #e2e8f0', borderRadius:'8px', zIndex:100, boxShadow:'0 10px 30px rgba(0,0,0,0.15)', maxHeight:'150px', overflowY:'auto', fontFamily: MANAGEMENT_FONT }
  };

  const selectedTripVehicle = tripVehicleOptions.find(v => String(v.registration_no) === String(formData.registrationNo));
  const assignedVehicleIds = new Set(trips.map(t => String(t.vehicle_id || '').trim()).filter(Boolean));
  const availableTripVehicleOptions = modalMode === 'add'
    ? tripVehicleOptions.filter(v => !assignedVehicleIds.has(String(v.registration_no || '').trim()))
    : tripVehicleOptions;
  const isDriverAutoFilled = Boolean(selectedTripVehicle?.driver_name);
  const isRouteLocked = !formData.vehicleId || !formData.driverName;
  const isCancelledStatus = (status) => String(status || '').trim().toLowerCase() === 'cancelled';
  const isCancelledTrip = modalMode === 'edit' && isCancelledStatus(formData.status);
  const isTripReadOnly = modalMode === 'view' || isCancelledTrip;
  const isStopEditingLocked = isRouteLocked || isCancelledTrip;

  const getStatusStyle = (status) => {
    const map = { 'In Progress':{ bg:'#eff6ff', color:'#2563eb' }, 'Completed':{ bg:'#f0fdf4', color:'#16a34a' }, 'Cancelled':{ bg:'#fef2f2', color:'#dc2626' }, 'Delayed':{ bg:'#fef3c7', color:'#d97706' }, 'Not Started':{ bg:'#f1f5f9', color:'#64748b' } };
    return map[status] || { bg:'#f1f5f9', color:'#64748b' };
  };

  // ── Map phase hint config ─────────────────────────────────────────────────
  const phaseHints = {
  start: { text: 'Click map to set',   accent: '🟢 Start Point',  color: '#22c55e' },
  end:   { text: 'Click map to set',   accent: '🔴 Destination',  color: '#ef4444' },
  stop:  { text: 'Click map to add a', accent: '🟠 Stop',         color: STOP_COLOR },
  done:  { text: '✅ Route set! Click to', accent: 'reset',        color: '#3b82f6' },
};
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="trip-management-root" style={styles.container}>
      <style>{`
        .trip-management-root,
        .trip-management-root * {
          font-family: ${MANAGEMENT_FONT} !important;
        }
      `}</style>
      <AppNotification
        notification={notification}
        confirm={
          deleteTripId ? {
            title: 'Confirm Delete',
            message: 'Are you sure you want to delete this trip? This action cannot be undone.',
            confirmLabel: 'Delete',
            variant: 'danger'
          } : showCancelConfirm && cancelTarget ? {
            title: 'Confirm Cancellation',
            message: `Are you sure you want to cancel ${cancelTarget.trip_name}? Reason: ${cancelReason.trim()}`,
            confirmLabel: 'Cancel Trip',
            variant: 'danger'
          } : null
        }
        onClose={() => setNotification(null)}
        onCancelConfirm={() => {
          if (deleteTripId) setDeleteTripId(null);
          else setShowCancelConfirm(false);
        }}
        onConfirm={deleteTripId ? confirmDeleteTrip : confirmCancelTrip}
      />
      {showFullscreen && <NotificationCenter onClose={() => setShowFullscreen(false)} onCountChange={setUnresolvedCount} getHeaders={getHeaders}/>}

      {/* Header */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems: isMobile ? 'flex-start' : 'center', gap:'14px', flexWrap:'wrap', marginBottom:'25px' }}>
      <div>  <h2 style={{ color:'#1F3A5F', fontWeight:'800', fontSize: isMobile ? '22px' : '26px', margin:0, display:'flex', alignItems:'center', gap:'10px' }}>
          <MapPin size={28}/> Trip Management
        </h2>
         <p
      style={{
        marginTop: '8px',
        marginLeft: '44px',
        fontSize: '14px',
        color: '#64748b',
        fontWeight: '700'
      }}
    >
      Manage and track vehicle trips from start to destination with real-time visibility and control
    </p>
    </  div>
        <div style={{ display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap' }}>
          <div ref={bellDropdownRef} style={{ position:'relative' }}>
            <button onClick={() => setShowAlerts(!showAlerts)} style={{ position:'relative', cursor:'pointer', padding:'10px 13px', backgroundColor:'#fff', borderRadius:'10px', border:'1px solid #e2e8f0', boxShadow:'0 2px 8px rgba(0,0,0,0.06)', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <Bell size={20} color={showAlerts?'#3b82f6':'#1F3A5F'}/>
              {unresolvedCount > 0 && <span style={{ position:'absolute', top:'-5px', right:'-5px', backgroundColor:'#ef4444', color:'#fff', fontSize:'10px', fontWeight:'800', padding:'2px 6px', borderRadius:'10px', border:'2px solid #f8fafc', lineHeight:'1.2' }}>{unresolvedCount > 99 ? '99+' : unresolvedCount}</span>}
            </button>
            {showAlerts && <div style={{ position:'absolute', top:'calc(100% + 10px)', right: isMobile ? '-8px' : 0, zIndex:999 }}><BellDropdownPanel onCountChange={setUnresolvedCount} onOpenFullscreen={() => { setShowAlerts(false); setShowFullscreen(true); }} getHeaders={getHeaders}/></div>}
          </div>
          {String(userData?.role).toLowerCase() !== 'superadmin' && (
            <button style={{ ...styles.btnPrimary, display:'flex', alignItems:'center', gap:'8px' }} onClick={() => openModal('add')}>
              <Plus size={18}/> Create New Trip
            </button>
          )}
        </div>
      </div>

      {/* Filter bar */}
      <div style={{ display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap', marginBottom:'24px' }}>
        <div style={{ position:'relative', maxWidth:'450px', width:'100%', display:'flex', alignItems:'center' }}>
          <input style={{ width:'100%', padding:'14px 50px 14px 25px', fontSize:'14px', fontWeight:'500', color:'#64748b', backgroundColor:'#f1f5f9', border:'none', borderRadius:'50px', outline:'none', letterSpacing:'0.5px', boxShadow:'inset 2px 2px 5px #e2e8f0, inset -3px -3px 7px #ffffff, 2px 2px 10px rgba(0,0,0,0.05)', boxSizing:'border-box' }} placeholder="SEARCH TRIPS..." value={globalSearch} onChange={e => setGlobalSearch(e.target.value)}/>
          <Search size={16} style={{ position:'absolute', right:'20px', color:'#94a3b8', pointerEvents:'none' }}/>
        </div>
        {!isMobile && <div style={{ width:'1px', height:'32px', backgroundColor:'#e2e8f0', flexShrink:0 }}/>}
        <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
          <span style={{ fontSize:'12px', fontWeight:'700', color:'#64748b', whiteSpace:'nowrap' }}>Status</span>
          <select style={{ padding:'9px 32px 9px 12px', borderRadius:'8px', border:'1px solid #e2e8f0', fontSize:'13px', color:'#1F3A5F', outline:'none', backgroundColor:'#fff', fontWeight:'600', cursor:'pointer', appearance:'none', backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`, backgroundRepeat:'no-repeat', backgroundPosition:'right 10px center' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="All">All Statuses</option>
            {["Not Started","In Progress","Completed","Cancelled","Delayed"].map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        {!isMobile && <div style={{ width:'1px', height:'32px', backgroundColor:'#e2e8f0', flexShrink:0 }}/>}
        <div style={{ display:'flex', alignItems:'center', gap:'8px', flexWrap:'wrap' }}>
          <span style={{ fontSize:'12px', fontWeight:'700', color:'#64748b', whiteSpace:'nowrap' }}>FROM:</span>
          <input type="date" style={{ padding:'9px 12px', borderRadius:'8px', border:'1px solid #e2e8f0', fontSize:'13px', color:'#1F3A5F', outline:'none', backgroundColor:'#fff', fontWeight:'500', cursor:'pointer' }} value={startDateFilter} onChange={e => setStartDateFilter(e.target.value)}/>
          <span style={{ fontSize:'12px', fontWeight:'700', color:'#64748b', whiteSpace:'nowrap' }}>TO:</span>
          <input type="date" style={{ padding:'9px 12px', borderRadius:'8px', border:'1px solid #e2e8f0', fontSize:'13px', color:'#1F3A5F', outline:'none', backgroundColor:'#fff', fontWeight:'500', cursor:'pointer' }} value={endDateFilter} onChange={e => setEndDateFilter(e.target.value)}/>
        </div>
        <div style={{ marginLeft: isMobile ? 0 : 'auto' }}>
          <button style={{ ...styles.btnPrimary, whiteSpace:'nowrap' }} onClick={exportDistanceReport}>Export Report</button>
        </div>
      </div>

      {/* Trips table */}
      <div style={{ backgroundColor:'#fff', borderRadius:'14px', overflowX:'auto', overflowY:'hidden', boxShadow:'0 2px 8px rgba(0,0,0,0.05)' }}>
        <table style={{ width:'100%', minWidth: isMobile ? '780px' : '100%', borderCollapse:'collapse' }}>
          <thead>
            <tr style={{ backgroundColor:'#1F3A5F', textAlign:'left', borderBottom:'1px solid #e2e8f0', }}>
              <th style={{ padding:'14px 24px', fontSize:'13px', fontWeight:'bold', color:'#ffffff' }}>DETAILS</th>
              <th style={{ padding:'14px 24px', fontSize:'13px', fontWeight:'bold', color:'#ffffff' }}>VEHICLE / DRIVER</th>
              <th style={{ padding:'14px 24px', fontSize:'13px', fontWeight:'bold', color:'#ffffff'}}>STOPS</th>
              <th style={{ padding:'14px 24px', fontSize:'13px', fontWeight:'bold', color:'#ffffff'}}>DISTANCE TRAVELLED</th>
              <th style={{ padding:'14px 24px', fontSize:'13px', fontWeight:'bold', color:'#ffffff' }}>STATUS</th>
              <th style={{ padding:'14px 24px', fontSize:'13px', fontWeight:'bold', color:'#ffffff' }}>ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {filteredTrips.length === 0 ? (
              <tr><td colSpan={6} style={{ padding:'60px', textAlign:'center', color:'#94a3b8' }}>
                <MapPin size={32} style={{ opacity:0.25, display:'block', margin:'0 auto 12px' }}/>
                <div style={{ fontWeight:'700', fontSize:'14px' }}>No trips found</div>
              </td></tr>
            ) : filteredTrips.map((t, idx) => {
              const statusStyle = getStatusStyle(t.status);
              const stopCount   = (t.stops || []).length;
              const isRowCancelled = isCancelledStatus(t.status);
              return (
                <tr key={t.id} style={{ borderBottom:'1px solid #f1f5f9', backgroundColor:idx%2===0?'#fff':'#fafbfc', transition:'background 0.1s' }}>
                  <td style={{ padding:'16px 24px' }}><span style={{ fontWeight:'700', fontSize:'14px', color:'#1F3A5F' }}>{t.trip_name}</span></td>
                  <td style={{ padding:'16px 24px' }}>
                    <span style={{ fontWeight:'600', fontSize:'14px', color:'#1F3A5F' }}>{t.vehicle_id}</span>
                    {t.driver_name && <div style={{ fontSize:'12px', color:'#64748b', marginTop:'2px' }}>{t.driver_name}</div>}
                  </td>
                  <td style={{ padding:'16px 24px' }}>
                    {stopCount > 0
                      ? <span style={{ display:'inline-flex', alignItems:'center', gap:'5px', backgroundColor:'#fff7ed', border:'1px solid #fed7aa', color:'#c2410c', padding:'3px 10px', borderRadius:'20px', fontSize:'11px', fontWeight:'800' }}>
                          <StopCircle size={11}/> {stopCount} stop{stopCount > 1 ? 's' : ''}
                        </span>
                      : <span style={{ color:'#cbd5e1', fontSize:'12px' }}>—</span>
                    }
                  </td>
                  <td style={{ padding:'16px 24px' }}>
                    <span style={{ fontWeight:'700', fontSize:'14px', color:'#1F3A5F' }}>{Number(t.distance_traveled_km || 0).toFixed(2)} km</span>
                  </td>
                  <td style={{ padding:'16px 24px' }}>
                    <span style={{ padding:'4px 14px', borderRadius:'20px', backgroundColor:statusStyle.bg, color:statusStyle.color, fontSize:'11px', fontWeight:'800', display:'inline-block' }}>{t.status}</span>
                  </td>
                  <td style={{ padding:'16px 24px' }}>
                    <div style={{ display:'flex', gap:'14px', alignItems:'center' }}>
                      <Eye    size={19} color="#6366f1" cursor="pointer" title="View"   onClick={() => openModal('view', t)}/>
                      {String(userData?.role).toLowerCase() !== 'superadmin' && (
                        isRowCancelled
                          ? <Pencil size={17} color="#cbd5e1" cursor="not-allowed" title="Cancelled trips cannot be edited"/>
                          : <Pencil size={17} color="#f59e0b" cursor="pointer" title="Edit" onClick={() => openModal('edit', t)}/>
                      )}
                      {/* {t.status !== 'Cancelled' && t.status !== 'Completed' && (
                        <X size={19} color="#dc2626" cursor="pointer" title="Cancel Trip" onClick={() => openCancelTrip(t)}/>
                      )} */}
                      {String(userData?.role).toLowerCase() !== 'superadmin' && (
                        <Trash2 size={19} color="#ef4444" cursor="pointer" title="Delete" onClick={() => handleDelete(t.id)}/>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {cancelTarget && !showCancelConfirm && (
        <div style={{ position:'fixed', inset:0, backgroundColor:'rgba(15,23,42,0.65)', display:'flex', justifyContent:'center', alignItems:'center', zIndex:1500, padding:'24px', boxSizing:'border-box' }} onClick={closeCancelTrip}>
          <div style={{ width:'100%', maxWidth:'500px', backgroundColor:'#fff', borderRadius:'24px', boxShadow:'0 30px 65px rgba(15,23,42,0.18)', overflow:'hidden', border:'1px solid rgba(15,23,42,0.08)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'20px 24px', borderBottom:'1px solid #e5e7eb' }}>
              <span style={{ fontSize:'16px', fontWeight:'800', color:'#111827' }}>Cancellation Reason</span>
              <button type="button" onClick={closeCancelTrip} style={{ border:'none', background:'transparent', cursor:'pointer', color:'#6b7280', display:'flex', alignItems:'center' }}>
                <X size={18}/>
              </button>
            </div>
            <div style={{ padding:'20px 24px' }}>
              <div style={{ fontSize:'14px', color:'#334155', lineHeight:1.6, marginBottom:'14px' }}>
                Please enter the reason for cancelling <strong>{cancelTarget.trip_name}</strong>.
              </div>
              <textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                rows={4}
                maxLength={250}
                autoFocus
                placeholder="Enter cancellation reason..."
                style={{ width:'100%', resize:'vertical', border:'1px solid #cbd5e1', borderRadius:'12px', padding:'12px 14px', fontSize:'14px', color:'#1F3A5F', outline:'none', boxSizing:'border-box', fontFamily:"'Inter', sans-serif" }}
              />
              <div style={{ marginTop:'8px', textAlign:'right', color:'#94a3b8', fontSize:'11px', fontWeight:'700' }}>{cancelReason.length}/250</div>
            </div>
            <div style={{ padding:'0 24px 24px', display:'flex', justifyContent:'flex-end', gap:'12px' }}>
              <button type="button" onClick={closeCancelTrip} style={{ padding:'12px 24px', backgroundColor:'#fff', border:'1px solid #e2e8f0', borderRadius:'10px', cursor:'pointer', fontWeight:'bold', color:'#64748b' }}>Close</button>
              <button type="button" onClick={requestCancelConfirmation} style={{ display:'flex', alignItems:'center', gap:'8px', padding:'12px 24px', backgroundColor:'#dc2626', color:'#fff', border:'none', borderRadius:'10px', cursor:'pointer', fontWeight:'bold' }}>Continue</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal */}
      {modalMode && (
        <div style={{ position:'fixed', inset:0, backgroundColor:'rgba(31,58,95,0.4)', backdropFilter:'blur(6px)', display:'flex', justifyContent:'center', alignItems:'center', zIndex:1200 }}>
          <div style={styles.modal}>
            {/* ── Form panel ── */}
            <div style={styles.formPanel}>
              <X style={{ position:'absolute', right:'35px', top:'35px', cursor:'pointer', color:'#94a3b8', zIndex:100 }} onClick={closeModal}/>
              <h2 style={{ color:'#1F3A5F', fontWeight:'800', marginBottom:'25px', borderLeft:'6px solid #1F3A5F', paddingLeft:'15px' }}>
                {modalMode === 'view' ? 'Trip' : modalMode === 'edit' ? 'Edit Trip' : 'Register Trip'}
              </h2>

              {/* View — live telemetry cards */}
              {modalMode === 'view' && (
                <div style={{ marginBottom:'20px' }}>
                  <div style={{ display:'flex', gap:'12px', marginBottom:'12px', flexWrap:'wrap' }}>
                    <div style={{ flex:1, backgroundColor:'#f8fafc', borderRadius:'14px', padding:'14px 18px', border:'1px solid #e2e8f0' }}>
                      <div style={{ fontSize:'10px', fontWeight:'800', color:'#94a3b8', marginBottom:'4px' }}>LIVE SPEED</div>
                      <div style={{ fontSize:'22px', fontWeight:'900', color:'#1F3A5F' }}>{liveSpeed !== null ? `${liveSpeed} km/h` : '— km/h'}</div>
                    </div>
                    <div style={{ flex:1, backgroundColor:'#f8fafc', borderRadius:'14px', padding:'14px 18px', border:'1px solid #e2e8f0' }}>
                      <div style={{ fontSize:'10px', fontWeight:'800', color:'#94a3b8', marginBottom:'4px' }}>TRIP STATUS</div>
                      <div style={{ fontSize:'14px', fontWeight:'800', color:'#1F3A5F' }}>{liveTripStatus || formData.status || '—'}</div>
                    </div>
                    <div style={{ flex:1, backgroundColor:'#f8fafc', borderRadius:'14px', padding:'14px 18px', border:'1px solid #e2e8f0' }}>
                      <div style={{ fontSize:'10px', fontWeight:'800', color:'#94a3b8', marginBottom:'4px' }}>DISTANCE TRAVELLED</div>
                      <div style={{ fontSize:'22px', fontWeight:'900', color:'#1F3A5F' }}>{liveDistanceKm !== null ? `${Number(liveDistanceKm).toFixed(2)} km` : '— km'}</div>
                    </div>
                  </div>
                  {deviationInfo ? (
                    <div style={{ backgroundColor:'#fef2f2', border:'1px solid #fecaca', borderRadius:'14px', padding:'14px 18px', display:'flex', flexDirection:'column', gap:'8px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                        <AlertTriangle size={18} color="#dc2626"/>
                        <span style={{ fontWeight:'900', fontSize:'13px', color:'#dc2626' }}>{deviationInfo?.alertSuppressed ? 'VEHICLE OFF ROUTE' : 'ROUTE DEVIATION DETECTED'}</span>
                      </div>
                  <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'8px' }}>
                        <div style={{ fontSize:'11px', color:'#7f1d1d' }}><b>Off-route by:</b><br/><span style={{ fontSize:'18px', fontWeight:'900' }}>{deviationInfo?.deviationMeters ? parseFloat(deviationInfo.deviationMeters).toFixed(0) : '—'}m</span></div>
                        <div style={{ fontSize:'11px', color:'#7f1d1d' }}><b>{deviationInfo?.alertSuppressed ? 'Alert:' : 'Severity:'}</b><br/><span style={{ fontSize:'18px', fontWeight:'900' }}>{deviationInfo?.alertSuppressed ? 'Suppressed' : (deviationInfo?.severity || '—')}</span></div>
                      </div>
                    </div>
                  ) : liveSpeed !== null && (
                    <div style={{ backgroundColor:'#f0fdf4', border:'1px solid #bbf7d0', borderRadius:'14px', padding:'12px 18px', display:'flex', alignItems:'center', gap:'8px' }}>
                      <CheckCheck size={16} color="#15803d"/>
                      <span style={{ fontWeight:'800', fontSize:'12px', color:'#15803d' }}>Vehicle is on route</span>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleSave}>
                {/* Trip name */}
                <div style={{ marginBottom:'12px' }}>
                  <label style={styles.label}>Trip Name</label>
                  <input style={{ ...styles.input, width:'100%', padding:'10px 12px', boxSizing:'border-box' }} value={formData.tripName} onChange={e => setFormData({ ...formData, tripName:e.target.value })} disabled={isTripReadOnly} placeholder="Enter Trip Name"/>
                </div>

                {/* NEW — Start date & time */}
                <div style={{ marginBottom:'12px' }}>
                  <label style={styles.label}>Start Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    style={{ ...styles.input, width:'100%', padding:'10px 12px', boxSizing:'border-box' }}
                    value={formData.startDateTime}
                    min={toDateTimeInputValue(new Date())}
                    onChange={e => setFormData({ ...formData, startDateTime: e.target.value })}
                    disabled={isTripReadOnly}
                  />
                </div>

                {/* Vehicle + Driver */}
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'15px', marginBottom:'12px' }}>
                  <div style={{ position:'relative' }}>
                    <label style={styles.label}>Vehicle (VID)</label>
                    <select
                      style={{ ...styles.input, width:'100%', boxSizing:'border-box', backgroundColor:'#fff' }}
                      value={formData.registrationNo}
                      onChange={e => handleTripVehicleChange(e.target.value)}
                      disabled={isTripReadOnly}
                      required
                    >
                      <option value="">Select vehicle</option>
                      {availableTripVehicleOptions.map(v => (
                        <option key={v.id} value={v.registration_no}>
                          {v.registration_no}{v.driver_name ? ` - ${v.driver_name}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ position:'relative' }}>
                    <label style={styles.label}>Driver Name</label>
                    <input style={{ ...styles.input, width:'100%', boxSizing:'border-box' }} placeholder="Search driver..." value={formData.driverName}
                      onFocus={() => handleLiveSearch('drivers','')}
                      onChange={e => { setFormData(prev => ({ ...prev, driverName:e.target.value })); handleLiveSearch('drivers', e.target.value); }}
                      disabled={isTripReadOnly || !formData.registrationNo || isDriverAutoFilled} required/>
                    {results.drivers.length > 0 && (
                      <div style={styles.dropdown}>
                        {results.drivers.map(d => (
                          <div style={{ padding:'10px', cursor:'pointer' }} key={d.id} onClick={() => { setFormData(prev => ({ ...prev, driverName:d.driver_name })); setResults(prev => ({ ...prev, drivers:[] })); }}>{d.driver_name}</div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Route section */}
                <div style={{ padding:'14px 16px', backgroundColor:'#f8fafc', borderRadius:'12px', border:'1px solid #eef2f6', marginBottom:'12px', opacity:isRouteLocked?0.6:1 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'10px' }}>
                    <label style={{ fontSize:'11px', fontWeight:'800', color:isRouteLocked?'#94a3b8':'#1F3A5F' }}>ASSIGN TRIP ROUTE</label>
                    <label style={{ display:'flex', alignItems:'center', gap:'5px', cursor:'pointer', fontSize:'11px', fontWeight:'700', color:'#64748b' }}>
                      <input type="checkbox" checked={isManualMode} onChange={e => handleManualModeChange(e.target.checked)} disabled={isRouteLocked || isTripReadOnly}/> MANUAL COORDINATES
                    </label>
                  </div>

                  {!isManualMode ? (
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'12px' }}>
                      <div style={{ position:'relative' }}>
                        <label style={styles.label}>From (Start Point)</label>
                        <input style={{ ...styles.input, width:'100%', padding:'10px 12px', boxSizing:'border-box' }} placeholder="Type or click map…"
                          value={modalMode === 'view' ? (formData.startPlace || (formData.startLat && formData.startLng ? `${parseFloat(formData.startLat).toFixed(5)}, ${parseFloat(formData.startLng).toFixed(5)}` : '')) : formData.startPlace}
                          onChange={e => handleRoutePlaceInputChange('start', e.target.value)}
                          disabled={isRouteLocked || isTripReadOnly}/>
                        {results.startPoints.length > 0 && (
                          <div style={styles.dropdown}>
                            {results.startPoints.map((p,i) => (
                              <div style={{ padding:'10px', cursor:'pointer' }} key={i} onClick={() => { setFormData(prev => { const u = { ...prev, startPlace:p.displayName, startLat:p.lat, startLng:p.lng }; if (u.endLat && u.endLng) calculateAndDrawRoute(p.lat, p.lng, u.endLat, u.endLng, stops); return u; }); setResults(prev => ({ ...prev, startPoints:[] })); }}>{p.displayName}</div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div style={{ position:'relative' }}>
                        <label style={styles.label}>To (Destination)</label>
                        <input style={{ ...styles.input, width:'100%', padding:'10px 12px', boxSizing:'border-box' }} placeholder="Type or click map…"
                          value={modalMode === 'view' ? (formData.endPlace || (formData.endLat && formData.endLng ? `${parseFloat(formData.endLat).toFixed(5)}, ${parseFloat(formData.endLng).toFixed(5)}` : '')) : formData.endPlace}
                          onChange={e => handleRoutePlaceInputChange('end', e.target.value)}
                          disabled={isRouteLocked || isTripReadOnly}/>
                        {results.endPoints.length > 0 && (
                          <div style={styles.dropdown}>
                            {results.endPoints.map((p,i) => (
                              <div style={{ padding:'10px', cursor:'pointer' }} key={i} onClick={() => { setFormData(prev => { const u = { ...prev, endPlace:p.displayName, endLat:p.lat, endLng:p.lng }; if (u.startLat && u.startLng) calculateAndDrawRoute(u.startLat, u.startLng, p.lat, p.lng, stops); return u; }); setResults(prev => ({ ...prev, endPoints:[] })); }}>{p.displayName}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'12px' }}>
                      <div>
                        <label style={styles.label}>Start Lat, Lng</label>
                        <input style={{ ...styles.input, width:'100%', padding:'10px 12px', boxSizing:'border-box' }} placeholder="e.g. 17.3, 78.4" value={manualStart} onChange={e => setManualStart(e.target.value)} disabled={isRouteLocked || isTripReadOnly}/>
                      </div>
                      <div>
                        <label style={styles.label}>End Lat, Lng</label>
                        <input style={{ ...styles.input, width:'100%', padding:'10px 12px', boxSizing:'border-box' }} placeholder="e.g. 12.9, 77.5" value={manualEnd} onChange={e => setManualEnd(e.target.value)} disabled={isRouteLocked || isTripReadOnly}/>
                      </div>
                      {modalMode !== 'view' && (
                        <div style={{ gridColumn:'1 / -1' }}>
                          <button type="button" onClick={() => {
                            const sp = manualStart.trim().split(',').map(s => s.trim()); const ep = manualEnd.trim().split(',').map(s => s.trim());
                            const sLat = parseFloat(sp[0]), sLng = parseFloat(sp[1]), eLat = parseFloat(ep[0]), eLng = parseFloat(ep[1]);
                            if (isNaN(sLat)||isNaN(sLng)) { showNotification('Enter valid Start Lat, Lng'); return; }
                            if (isNaN(eLat)||isNaN(eLng)) { showNotification('Enter valid End Lat, Lng'); return; }
                            clearRouteLayers(); clearClickMarkers();
                            setFormData(prev => ({ ...prev, startPlace:'', endPlace:'', startLat:sLat, startLng:sLng, endLat:eLat, endLng:eLng, distanceKm:'', duration:'' }));
                            calculateAndDrawRoute(sLat, sLng, eLat, eLng, stops);
                          }} disabled={isRouteLocked || isTripReadOnly} style={{ ...styles.btnPrimary, width:'100%', padding:'10px', fontSize:'12px', display:'flex', alignItems:'center', justifyContent:'center', gap:'6px', opacity:(isRouteLocked || isTripReadOnly)?0.5:1, cursor:(isRouteLocked || isTripReadOnly)?'not-allowed':'pointer' }}>
                            <Navigation size={14}/> Generate Route from Coordinates
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* ── STOPS SECTION ── */}
                {modalMode !== 'view' && (
                  <div style={{ marginBottom:'12px' }}>
                    {/* Section header */}
                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'10px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                        <div style={{ width:'4px', height:'18px', backgroundColor:STOP_COLOR, borderRadius:'2px' }}/>
                        <span style={{ fontSize:'11px', fontWeight:'800', color:'#1F3A5F', textTransform:'uppercase', letterSpacing:'0.06em' }}>
                          Stops <span style={{ color:'#94a3b8', fontWeight:'600' }}>({stops.length})</span>
                        </span>
                      </div>
                      {/* Phase switcher for map clicking */}
                      {!isStopEditingLocked && formData.startLat && formData.endLat && (
                        <div style={{ display:'flex', gap:'4px' }}>
                          {[
                            { phase:'stop', label:'+ Stop via map', color: STOP_COLOR },
                            { phase:'end',  label:'Set End via map', color:'#ef4444' },
                          ].map(btn => (
                            <button key={btn.phase} type="button"
                              onClick={() => { mapClickPhaseRef.current = btn.phase; setMapClickPhase(btn.phase); }}
                              style={{ padding:'4px 10px', fontSize:'10px', fontWeight:'800', borderRadius:'6px', cursor:'pointer', border:`1.5px solid ${btn.color}`, backgroundColor: mapClickPhase===btn.phase ? btn.color : 'transparent', color: mapClickPhase===btn.phase ? '#fff' : btn.color, transition:'all 0.15s' }}
                            >{btn.label}</button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Stop list */}
                    <div style={{ maxHeight:'240px', overflowY:'auto', paddingRight:'2px' }}>
                      {stops.length === 0 ? (
                        <div style={{ padding:'16px', textAlign:'center', color:'#94a3b8', fontSize:'12px', backgroundColor:'#f8fafc', borderRadius:'10px', border:'1px dashed #e2e8f0' }}>
                          No stops yet. Click map in stop mode or use the button below.
                        </div>
                      ) : stops.map((s, i) => (
                        <StopRow
                          key={i}
                          stop={s}
                          index={i}
                          onChange={updateStop}
                          onRemove={removeStop}
                          onPlaceSearch={handleStopPlaceSearch}
                          placeResults={stopPlaceResults[i] || []}
                          onSelectPlace={handleSelectStopPlace}
                          disabled={isCancelledTrip}
                        />
                      ))}
                    </div>

                    <button type="button" onClick={addEmptyStop} disabled={isStopEditingLocked}
                      style={{ marginTop:'8px', width:'100%', padding:'9px', borderRadius:'10px', border:`1.5px dashed ${STOP_COLOR}`, backgroundColor:'#fff7ed', color:STOP_COLOR, fontSize:'12px', fontWeight:'800', cursor:isStopEditingLocked?'not-allowed':'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:'6px', opacity:isStopEditingLocked?0.5:1 }}>
                      <Plus size={13}/> Add Stop Manually
                    </button>
                  </div>
                )}

                {/* View mode — stops read-only list */}
                {modalMode === 'view' && stops.length > 0 && (
                  <div style={{ marginBottom:'16px' }}>
                    <div style={{ fontSize:'11px', fontWeight:'800', color:'#64748b', textTransform:'uppercase', marginBottom:'8px', display:'flex', alignItems:'center', gap:'6px' }}>
                      <StopCircle size={13} color={STOP_COLOR}/> Stops
                    </div>
                    {stops.map((s, i) => (
                      <div key={i} style={{ display:'flex', alignItems:'center', gap:'10px', padding:'8px 12px', backgroundColor:'#f8fafc', borderRadius:'8px', marginBottom:'6px', border:'1px solid #eef2f6' }}>
                        <div style={{ width:'22px', height:'22px', borderRadius:'50%', backgroundColor:STOP_COLOR, color:'#fff', fontWeight:'900', fontSize:'11px', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>{i+1}</div>
                        <div style={{ flex:1 }}>
                          <div style={{ fontSize:'12px', fontWeight:'700', color:'#1F3A5F' }}>{s.stop_name}</div>
                          {s.estimated_arrival && <div style={{ fontSize:'11px', color:'#94a3b8', marginTop:'2px' }}>ETA: {new Date(s.estimated_arrival).toLocaleString('en-IN')}</div>}
                        </div>
                        <div style={{ fontSize:'10px', color:'#cbd5e1' }}>{s.lat && s.lng ? `${parseFloat(s.lat).toFixed(4)}, ${parseFloat(s.lng).toFixed(4)}` : ''}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Distance / Duration */}
                <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap:'12px', marginBottom:'16px' }}>
                  <div><label style={styles.label}>Distance (Auto KM)</label><input style={{ ...styles.input, width:'100%', padding:'10px 12px', boxSizing:'border-box', backgroundColor:'#f8fafc', fontWeight:'700' }} value={formData.distanceKm} readOnly/></div>
                  <div><label style={styles.label}>Duration (Auto Hours)</label><input style={{ ...styles.input, width:'100%', padding:'10px 12px', boxSizing:'border-box', backgroundColor:'#f8fafc', fontWeight:'700' }} value={formData.duration} readOnly/></div>
                </div>

                <div style={{ display:'flex', justifyContent:'space-between', gap:'10px', marginTop:'16px', flexWrap:'wrap' }}>
                  <div style={{ display:'flex', gap:'10px', flexWrap:'wrap' }}>
                    {modalMode !== 'add' && formData.id && formData.status !== 'Cancelled' && formData.status !== 'Completed' && (
                      <button
                        type="button"
                        style={{ padding:'12px 22px', borderRadius:'10px', border:'none', cursor:'pointer', fontWeight:'800', backgroundColor:'#f97316', color:'#fff' }}
                        onClick={() => openCancelTrip({
                          id: formData.id,
                          trip_name: formData.tripName,
                          status: formData.status
                        })}
                      >
                        Cancel Trip
                      </button>
                    )}
                    {modalMode !== 'add' && formData.id && (
                      <button
                        type="button"
                        style={{ padding:'12px 22px', borderRadius:'10px', border:'1px solid #fecaca', cursor:'pointer', fontWeight:'800', backgroundColor:'#fef2f2', color:'#dc2626' }}
                        onClick={() => handleDelete(formData.id)}
                      >
                        Delete Trip
                      </button>
                    )}
                  </div>
                  <div style={{ display:'flex', gap:'10px', flexWrap:'wrap', marginLeft:'auto' }}>
                    <button type="button" style={{ padding:'12px 25px', borderRadius:'10px', border:'none', cursor:'pointer', fontWeight:'700' }} onClick={closeModal}>Close</button>
                    {modalMode !== 'view' && (
                      <button type="submit" disabled={loading || isRouteLocked || isCancelledTrip} style={{ ...styles.btnPrimary, padding:'12px 40px', opacity:(loading || isRouteLocked || isCancelledTrip)?0.5:1, cursor:(loading || isRouteLocked || isCancelledTrip)?'not-allowed':'pointer' }}>
                        {loading ? "Saving..." : modalMode === 'edit' ? "Save Changes" : "Confirm & Create Trip"}
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </div>

            {/* ── Map panel ── */}
            <div style={styles.mapPanel}>
              {modalMode === 'view' && !liveLocationReceived && (
                <div role="status" style={{ position:'absolute', top:'16px', left:'50%', transform:'translateX(-50%)', zIndex:1000, backgroundColor:'rgba(15,23,42,0.88)', color:'#fff', borderRadius:'20px', padding:'8px 16px', fontSize:'12px', fontWeight:'700', whiteSpace:'nowrap' }}>
                  Waiting for GPS location from this vehicle…
                </div>
              )}
              {/* Phase hint banner */}
              {(modalMode === 'add' || modalMode === 'edit') && !isStopEditingLocked && (
                <div style={{ position:'absolute', top:'14px', left:'50%', transform:'translateX(-50%)', zIndex:1000, backgroundColor:'rgba(15,23,42,0.82)', color:'#fff', borderRadius:'22px', padding:'8px 18px', fontSize:'12px', fontWeight:'700', display:'flex', alignItems:'center', gap:'8px', backdropFilter:'blur(6px)', pointerEvents:'none', whiteSpace:'nowrap', boxShadow:'0 4px 20px rgba(0,0,0,0.25)' }}>
                  <MapPin size={13} color={phaseHints[mapClickPhase]?.color}/>
                  <span style={{ color:'#94a3b8' }}>{phaseHints[mapClickPhase]?.text}</span>
                  <span style={{ color:phaseHints[mapClickPhase]?.color }}>{phaseHints[mapClickPhase]?.accent}</span>
                </div>
              )}

              {/* Phase switcher pills — floating on map */}
              {(modalMode === 'add' || modalMode === 'edit') && !isStopEditingLocked && formData.startLat && formData.endLat && (
                <div style={{ position:'absolute', top:'56px', left:'50%', transform:'translateX(-50%)', zIndex:1000, display:'flex', gap:'6px', backdropFilter:'blur(6px)' }}>
                  {[
                    { phase:'stop', label:'➕ Add Stop', bg:'#fff7ed', border:STOP_COLOR, color:STOP_COLOR },
                    { phase:'end',  label:'🏁 Set End',  bg:'#fef2f2', border:'#ef4444', color:'#ef4444' },
                  ].map(btn => (
                    <button key={btn.phase} type="button"
                      onClick={() => { mapClickPhaseRef.current = btn.phase; setMapClickPhase(btn.phase); }}
                      style={{ padding:'5px 13px', fontSize:'11px', fontWeight:'800', borderRadius:'20px', cursor:'pointer', border:`1.5px solid ${btn.border}`, backgroundColor: mapClickPhase===btn.phase ? btn.border : btn.bg, color: mapClickPhase===btn.phase ? '#fff' : btn.color, transition:'all 0.15s', boxShadow:'0 2px 10px rgba(0,0,0,0.15)' }}
                    >{btn.label}</button>
                  ))}
                </div>
              )}

              {/* Locked hint */}
              {(modalMode === 'add' || modalMode === 'edit') && isRouteLocked && (
                <div style={{ position:'absolute', top:'14px', left:'50%', transform:'translateX(-50%)', zIndex:1000, backgroundColor:'rgba(100,116,139,0.85)', color:'#fff', borderRadius:'22px', padding:'8px 18px', fontSize:'12px', fontWeight:'700', backdropFilter:'blur(6px)', pointerEvents:'none', whiteSpace:'nowrap' }}>
                  🔒 Assign vehicle &amp; driver first to enable map picking
                </div>
              )}

              {modalMode === 'view' && (
                <div style={{ position:'absolute', bottom:'20px', left:'20px', zIndex:1000, backgroundColor:'rgba(255,255,255,0.95)', borderRadius:'12px', padding:'12px 16px', fontSize:'11px', fontWeight:'700', boxShadow:'0 4px 15px rgba(0,0,0,0.1)', display:'flex', flexDirection:'column', gap:'7px' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:'8px' }}><div style={{ width:12, height:12, borderRadius:'50%', backgroundColor:'#3b82f6', border:'2px solid #1F3A5F' }}/>Vehicle (live)</div>
                  <div style={{ display:'flex', alignItems:'center', gap:'8px' }}><div style={{ width:12, height:12, borderRadius:'50%', backgroundColor:'#fca5a5', border:'2px solid #ef4444' }}/>Deviated position</div>
                  <div style={{ display:'flex', alignItems:'center', gap:'8px' }}><div style={{ width:20, height:20, borderRadius:'50%', backgroundColor:STOP_COLOR, display:'flex', alignItems:'center', justifyContent:'center', fontSize:'9px', fontWeight:'900', color:'#fff' }}>①</div>Planned stop</div>
                </div>
              )}

              <div ref={mapContainerRef} style={{ width:'100%', height:'100%', zIndex:1 }}/>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1}50%{opacity:0.6} }
        tr:hover td { background-color: #f0f4ff !important; }
      `}</style>
    </div>
  );
}
