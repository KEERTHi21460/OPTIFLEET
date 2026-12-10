import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  Radio, Gauge, Timer, BatteryWarning, MapPinned, Siren,
  Mail, RotateCcw, Check, Loader2
} from 'lucide-react';

const DEVICES_URL = `${process.env.REACT_APP_API_BASE_URL}/api/devices`;
const deviceSettingsUrl = (deviceId) => `${process.env.REACT_APP_API_BASE_URL}/api/devices/${deviceId}/settings`;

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
  amber50: '#FDF3E3',
  danger: '#D64545',
};

const DEFAULT_SETTINGS = {
  reportingInterval: 30,
  gpsAccuracyMode: 'balanced',
  distanceUnit: 'km',
  speedLimitAlert: true,
  speedLimitValue: 100,
  idleTimeAlert: true,
  idleTimeMinutes: 15,
  lowBatteryAlert: true,
  lowBatteryPercent: 20,
  geofenceAlert: true,
  sosAlert: true,
  emailNotifications: true,
  notifyEmail: '',
};

function Toggle({ checked, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      style={{
        width: '44px',
        height: '25px',
        borderRadius: '999px',
        border: 'none',
        padding: '3px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        backgroundColor: checked ? COLORS.amber500 : '#D7DCE3',
        opacity: disabled ? 0.5 : 1,
        display: 'flex',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        transition: 'background-color 0.2s ease',
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: '19px',
          height: '19px',
          borderRadius: '50%',
          backgroundColor: COLORS.white,
          boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
          transition: 'transform 0.2s ease',
        }}
      />
    </button>
  );
}

function SettingRow({ icon: Icon, label, description, control, last }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '20px',
        padding: '18px 0',
        borderBottom: last ? 'none' : `1px solid ${COLORS.line}`,
      }}
    >
      <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', minWidth: 0 }}>
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            backgroundColor: COLORS.sky100,
            color: COLORS.navy700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Icon size={18} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '14px', fontWeight: 600, color: COLORS.ink }}>{label}</div>
          {description && (
            <div style={{ fontSize: '12.5px', color: COLORS.inkMuted, marginTop: '3px', lineHeight: 1.5 }}>
              {description}
            </div>
          )}
        </div>
      </div>
      <div style={{ flexShrink: 0, paddingTop: '2px' }}>{control}</div>
    </div>
  );
}

function SectionCard({ title, subtitle, children }) {
  return (
    <div
      style={{
        backgroundColor: COLORS.white,
        border: `1px solid ${COLORS.line}`,
        borderRadius: '16px',
        padding: '24px 26px',
        marginBottom: '20px',
      }}
    >
      <div style={{ marginBottom: '6px', fontSize: '16px', fontWeight: 700, color: COLORS.ink }}>{title}</div>
      {subtitle && (
        <div style={{ fontSize: '13px', color: COLORS.inkMuted, marginBottom: '8px' }}>{subtitle}</div>
      )}
      <div>{children}</div>
    </div>
  );
}

function NumberField({ value, onChange, min, max, step = 1, suffix, width = '90px', disabled }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        backgroundColor: disabled ? '#F1F3F5' : COLORS.canvas,
        border: `1px solid ${COLORS.line}`,
        borderRadius: '10px',
        padding: '6px 12px',
      }}
    >
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          width,
          border: 'none',
          background: 'transparent',
          outline: 'none',
          fontSize: '14px',
          fontWeight: 600,
          color: disabled ? COLORS.inkMuted : COLORS.ink,
          textAlign: 'right',
        }}
      />
      {suffix && <span style={{ fontSize: '12.5px', color: COLORS.inkMuted, fontWeight: 500 }}>{suffix}</span>}
    </div>
  );
}

function SegmentedControl({ options, value, onChange }) {
  return (
    <div
      style={{
        display: 'flex',
        backgroundColor: COLORS.canvas,
        border: `1px solid ${COLORS.line}`,
        borderRadius: '10px',
        padding: '3px',
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            style={{
              border: 'none',
              cursor: 'pointer',
              padding: '7px 14px',
              borderRadius: '8px',
              fontSize: '12.5px',
              fontWeight: 600,
              backgroundColor: active ? COLORS.navy900 : 'transparent',
              color: active ? COLORS.white : COLORS.inkMuted,
              transition: 'all 0.15s ease',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export default function DeviceSettings({ userData }) {
  const [devices, setDevices] = useState([]);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveState, setSaveState] = useState('idle'); // idle | saved | warning | error
  const [saveMessage, setSaveMessage] = useState('');

  const clientId = userData?.client_id || userData?.id || '';
  const requestHeaders = useMemo(() => {
    const token = localStorage.getItem('token');
    return {
      'x-client-id': String(clientId),
      'x-role': (userData?.role || 'admin').toLowerCase(),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  }, [clientId, userData?.role]);

  // Load the device list once, and default the selector to the first device.
  useEffect(() => {
    let cancelled = false;
    const loadDevices = async () => {
      setDevicesLoading(true);
      try {
        const res = await axios.get(DEVICES_URL, { headers: requestHeaders });
        const list = Array.isArray(res.data) ? res.data : [];
        if (!cancelled) {
          setDevices(list);
          setSelectedDeviceId((prev) => prev || (list[0] ? String(list[0].id) : ''));
        }
      } catch (error) {
        if (!cancelled) setDevices([]);
      } finally {
        if (!cancelled) setDevicesLoading(false);
      }
    };
    loadDevices();
    return () => { cancelled = true; };
  }, [requestHeaders]);

  // Reload settings whenever the selected device changes.
  useEffect(() => {
    if (!selectedDeviceId) { setIsLoading(false); return; }
    let cancelled = false;
    const loadSettings = async () => {
      setIsLoading(true);
      try {
        const res = await axios.get(deviceSettingsUrl(selectedDeviceId), { headers: requestHeaders });
        if (!cancelled && res.data) {
          const { device, ...settingsFields } = res.data;
          setSettings({ ...DEFAULT_SETTINGS, ...settingsFields, notifyEmail: settingsFields.notifyEmail || userData?.email || '' });
        }
      } catch (error) {
        if (!cancelled) setSettings({ ...DEFAULT_SETTINGS, notifyEmail: userData?.email || '' });
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    loadSettings();
    return () => { cancelled = true; };
  }, [selectedDeviceId, requestHeaders, userData?.email]);

  const selectedDevice = devices.find((d) => String(d.id) === String(selectedDeviceId));

  const update = (patch) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    setSaveState('idle');
    setSaveMessage('');
  };

  const handleSave = useCallback(async () => {
    if (!selectedDeviceId) return;
    setIsSaving(true);
    setSaveState('idle');
    setSaveMessage('');
    try {
      const res = await axios.put(deviceSettingsUrl(selectedDeviceId), settings, {
        headers: requestHeaders,
      });
      const delivery = res.data?.emailDelivery;
      if (delivery?.attempted && delivery.sent) {
        setSaveState('saved');
        setSaveMessage(`Settings saved and email sent to ${delivery.to}.`);
      } else if (delivery?.attempted) {
        setSaveState('warning');
        setSaveMessage(`Settings saved, but email could not be sent${delivery.error ? `: ${delivery.error}` : '.'}`);
      } else {
        setSaveState('saved');
        setSaveMessage('Settings saved successfully.');
      }
    } catch (error) {
      setSaveState('error');
      setSaveMessage(error.response?.data?.message || "Couldn't save your settings. Please try again.");
    } finally {
      setIsSaving(false);
      setTimeout(() => {
        setSaveState('idle');
        setSaveMessage('');
      }, 5000);
    }
  }, [settings, requestHeaders, selectedDeviceId]);

  const handleReset = () => {
    setSettings({ ...DEFAULT_SETTINGS, notifyEmail: userData?.email || '' });
    setSaveState('idle');
    setSaveMessage('');
  };

  if (devicesLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: COLORS.inkMuted, gap: '10px' }}>
        <Loader2 size={18} className="spin" style={{ animation: 'spin 1s linear infinite' }} />
        Loading devices...
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (devices.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: COLORS.inkMuted, fontSize: '14px' }}>
        No devices found. Add a device in Device Management first.
      </div>
    );
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', backgroundColor: COLORS.canvas }}>
      <div style={{ width: '100%', maxWidth: '1600px', margin: '0 auto', padding: '36px 40px 60px', boxSizing: 'border-box' }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '16px',
            marginBottom: '28px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: COLORS.amber500 }} />
              <span style={{ fontSize: '12px', fontWeight: 700, letterSpacing: '0.06em', color: COLORS.navy500, textTransform: 'uppercase' }}>
                Device Configuration
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 800, color: COLORS.ink, letterSpacing: '-0.02em' }}>
              Device Settings
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: '14px', color: COLORS.inkMuted, maxWidth: '480px' }}>
              Control how this device reports data, and when the system should alert you.
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
              <select
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: `1px solid ${COLORS.line}`,
                  fontSize: '13px',
                  fontWeight: 600,
                  color: COLORS.ink,
                  backgroundColor: COLORS.white,
                  minWidth: '260px',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.device_id}{d.device_model ? ` — ${d.device_model}` : ''}
                  </option>
                ))}
              </select>
              {selectedDevice && (
                <span style={{ fontSize: '12px', fontWeight: 700, color: COLORS.navy700, backgroundColor: COLORS.sky100, padding: '5px 12px', borderRadius: '999px' }}>
                  IMEI: {selectedDevice.imei_number || '—'}
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <button
              onClick={handleReset}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 16px',
                borderRadius: '10px',
                border: `1px solid ${COLORS.line}`,
                backgroundColor: COLORS.white,
                color: COLORS.inkMuted,
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={14} /> Reset to defaults
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving || isLoading}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                padding: '10px 18px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: COLORS.navy900,
                color: COLORS.white,
                fontWeight: 700,
                fontSize: '13px',
                cursor: isSaving ? 'default' : 'pointer',
                opacity: isSaving ? 0.75 : 1,
              }}
            >
              {isSaving ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Check size={14} />}
              {isSaving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </div>

        {saveState === 'saved' && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              backgroundColor: '#EAF7EE',
              color: '#1E7A3A',
              border: '1px solid #CBEBD4',
              borderRadius: '10px',
              padding: '10px 14px',
              fontSize: '13px',
              fontWeight: 600,
              marginBottom: '20px',
            }}
          >
            <Check size={15} /> {saveMessage || 'Settings saved successfully.'}
          </div>
        )}
        {saveState === 'warning' && (
          <div
            style={{
              backgroundColor: '#FFF7E6',
              color: '#925A00',
              border: '1px solid #F5D08A',
              borderRadius: '10px',
              padding: '10px 14px',
              fontSize: '13px',
              fontWeight: 600,
              marginBottom: '20px',
            }}
          >
            {saveMessage || 'Settings saved, but email could not be sent.'}
          </div>
        )}
        {saveState === 'error' && (
          <div
            style={{
              backgroundColor: '#FDECEC',
              color: COLORS.danger,
              border: '1px solid #F5C6C6',
              borderRadius: '10px',
              padding: '10px 14px',
              fontSize: '13px',
              fontWeight: 600,
              marginBottom: '20px',
            }}
          >
            {saveMessage || "Couldn't save your settings. Please try again."}
          </div>
        )}

        {isLoading && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: COLORS.inkMuted, fontSize: '13px', marginBottom: '20px' }}>
            <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
            Loading this device's settings...
          </div>
        )}

        {/* Tracking & Reporting  +  Notification channels, side by side on wide screens */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(440px, 1fr))',
            gap: '20px',
            alignItems: 'start',
            opacity: isLoading ? 0.5 : 1,
            pointerEvents: isLoading ? 'none' : 'auto',
          }}
        >
          <SectionCard title="Tracking & reporting" subtitle="Set how often devices ping their location and which units to display.">
            <SettingRow
              icon={Radio}
              label="Reporting interval"
              description="How frequently each device sends its GPS position to the server."
              control={
                <SegmentedControl
                  value={settings.reportingInterval}
                  onChange={(v) => update({ reportingInterval: v })}
                  options={[
                    { value: 10, label: '10s' },
                    { value: 30, label: '30s' },
                    { value: 60, label: '1m' },
                    { value: 300, label: '5m' },
                  ]}
                />
              }
            />
            <SettingRow
              icon={Gauge}
              label="GPS accuracy mode"
              description="Higher accuracy improves tracking precision but uses more device battery."
              control={
                <SegmentedControl
                  value={settings.gpsAccuracyMode}
                  onChange={(v) => update({ gpsAccuracyMode: v })}
                  options={[
                    { value: 'battery_saver', label: 'Battery saver' },
                    { value: 'balanced', label: 'Balanced' },
                    { value: 'high', label: 'High accuracy' },
                  ]}
                />
              }
            />
            <SettingRow
              icon={MapPinned}
              label="Distance unit"
              description="Applies to trip distances, speed, and geofence radii across the dashboard."
              last
              control={
                <SegmentedControl
                  value={settings.distanceUnit}
                  onChange={(v) => update({ distanceUnit: v })}
                  options={[
                    { value: 'km', label: 'Kilometers' },
                    { value: 'mi', label: 'Miles' },
                  ]}
                />
              }
            />
          </SectionCard>

          <SectionCard title="Notification channels" subtitle="Decide where alerts get delivered.">
            <SettingRow
              icon={Mail}
              label="Email notifications"
              description={settings.emailNotifications ? `Sent to ${settings.notifyEmail || 'your account email'}` : 'Turned off'}
              last={!settings.emailNotifications}
              control={<Toggle checked={settings.emailNotifications} onChange={(v) => update({ emailNotifications: v })} />}
            />
            {settings.emailNotifications && (
              <div style={{ padding: '0 0 18px 50px' }}>
                <input
                  type="email"
                  placeholder="Notification recipient email"
                  value={settings.notifyEmail}
                  onChange={(e) => update({ notifyEmail: e.target.value })}
                  style={{
                    width: '100%',
                    maxWidth: '320px',
                    padding: '9px 12px',
                    borderRadius: '9px',
                    border: `1px solid ${COLORS.line}`,
                    fontSize: '13px',
                    outline: 'none',
                    color: COLORS.ink,
                  }}
                />
              </div>
            )}
          </SectionCard>
        </div>

        {/* Alerts & Thresholds */}
        <SectionCard title="Alerts & thresholds" subtitle="Choose which events trigger a fleet alert, and set the limits that count as a breach.">
          <SettingRow
            icon={Gauge}
            label="Speed limit alerts"
            description="Notify when a vehicle exceeds the speed limit you set."
            control={
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <NumberField
                  value={settings.speedLimitValue}
                  min={20}
                  max={200}
                  suffix={settings.distanceUnit === 'km' ? 'km/h' : 'mph'}
                  disabled={!settings.speedLimitAlert}
                  onChange={(v) => update({ speedLimitValue: v })}
                />
                <Toggle checked={settings.speedLimitAlert} onChange={(v) => update({ speedLimitAlert: v })} />
              </div>
            }
          />
          <SettingRow
            icon={Timer}
            label="Idle time alerts"
            description="Notify when a vehicle's engine idles longer than this duration."
            control={
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <NumberField
                  value={settings.idleTimeMinutes}
                  min={1}
                  max={120}
                  suffix="min"
                  disabled={!settings.idleTimeAlert}
                  onChange={(v) => update({ idleTimeMinutes: v })}
                />
                <Toggle checked={settings.idleTimeAlert} onChange={(v) => update({ idleTimeAlert: v })} />
              </div>
            }
          />
          <SettingRow
            icon={BatteryWarning}
            label="Low device battery alerts"
            description="Notify when a tracker's battery falls below this level."
            control={
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <NumberField
                  value={settings.lowBatteryPercent}
                  min={1}
                  max={100}
                  suffix="%"
                  disabled={!settings.lowBatteryAlert}
                  onChange={(v) => update({ lowBatteryPercent: v })}
                />
                <Toggle checked={settings.lowBatteryAlert} onChange={(v) => update({ lowBatteryAlert: v })} />
              </div>
            }
          />
          <SettingRow
            icon={MapPinned}
            label="Geofence breach alerts"
            description="Notify when a vehicle enters or exits a saved geofence zone."
            control={<Toggle checked={settings.geofenceAlert} onChange={(v) => update({ geofenceAlert: v })} />}
          />
          <SettingRow
            icon={Siren}
            label="SOS / panic button alerts"
            description="Notify instantly when a driver triggers the SOS button on their device."
            last
            control={<Toggle checked={settings.sosAlert} onChange={(v) => update({ sosAlert: v })} />}
          />
        </SectionCard>
      </div>
    </div>
  );
}
