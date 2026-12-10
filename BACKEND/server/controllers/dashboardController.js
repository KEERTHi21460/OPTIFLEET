const axios = require("axios");
const { runDeviationCheck, processTelemetryData } = require('./tripController');
const pool = require("../config/db");
const {
  getUserTrackingDashboard,
  syncUserThingsBoardDashboard,
} = require("../services/thingsboardDashboardService");

const TB_URL = process.env.TB_URL;
const normalizeStatus = (value, fallback = null) => {
  if (value === null || value === undefined || value === "") return fallback;
  return String(value).trim().toLowerCase();
};
const MOVING_STATUSES = new Set(["moving"]);
const IDLE_STATUSES = new Set(["idle"]);

const chunkArray = (array, size) => {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
};
if (!TB_URL) {
  console.error("❌ CRITICAL ERROR: TB_URL is not defined in .env file!");
}

// 🔐 Token cache
let cachedToken = null;
let tokenExpiry  = null;

async function getToken() {
  if (cachedToken && tokenExpiry && Date.now() < tokenExpiry - 60000) {
    return cachedToken;
  }
  const res = await axios.post(`${TB_URL}/api/auth/login`, {
    username: process.env.TB_USERNAME,
    password: process.env.TB_PASSWORD,
  });
  cachedToken = res.data.token;
  const payload = JSON.parse(Buffer.from(cachedToken.split('.')[1], 'base64').toString());
  tokenExpiry = payload.exp * 1000;
  console.log("🔐 New TB token fetched, expires:", new Date(tokenExpiry).toLocaleString());
  return cachedToken;
}  

const getThingsBoardCustomerDevices = async (token) => {
  const devicesRes = await axios.get(
    `${TB_URL}/api/customer/b43b0090-ea34-11f0-9b1a-b7035ad5e55f/devices?pageSize=100&page=0`,
    { headers: { "X-Authorization": `Bearer ${token}` } }
  );
  return devicesRes.data.data || [];
};

const getAssignedThingsBoardDeviceIds = async (clientId) => {
  if (!clientId) return null;
  const result = await pool.query(
    `SELECT thingsboard_device_id
     FROM device_tb_mapping
     WHERE associated_user_id = $1
       AND thingsboard_device_id IS NOT NULL`,
    [clientId]
  );
  return new Set(result.rows.map((row) => row.thingsboard_device_id));
};

const getOrganizationDeviceIds = async (adminId) => {
  if (!adminId) return new Set();
  const result = await pool.query(
    `SELECT thingsboard_device_id
     FROM device_tb_mapping
     WHERE admin_id = $1
       AND thingsboard_device_id IS NOT NULL`,
    [adminId]
  );
  return new Set(result.rows.map((row) => row.thingsboard_device_id));
};

const getScopedThingsBoardDevices = async (token, currentUser = {}) => {
  const devices = await getThingsBoardCustomerDevices(token);
  const role = String(currentUser.role || "").toLowerCase();
  if (role === "superadmin") {
    return devices;
  } else if (role === "admin") {
    const orgDeviceIds = await getOrganizationDeviceIds(currentUser.client_id);
    return devices.filter((device) => orgDeviceIds.has(device.id?.id));
  } else if (role === "user" || role === "client") {
    const assignedDeviceIds = await getAssignedThingsBoardDeviceIds(currentUser.client_id);
    if (!assignedDeviceIds || assignedDeviceIds.size === 0) return [];
    return devices.filter((device) => assignedDeviceIds.has(device.id?.id));
  }
  return [];
};

// ✅ Dashboard test
exports.getDashboardData = async (req, res) => {
  res.json({ message: "Dashboard API working" });
};

exports.getTrackingDashboardLink = async (req, res) => {
  const currentUser = req.currentUser || {};
  try {
    if (!currentUser.client_id) {
      return res.status(401).json({ message: "Missing user context" });
    }
    const storedDashboard = await getUserTrackingDashboard(currentUser.client_id);
    let trackingDashboard = storedDashboard;
    try {
      trackingDashboard = await syncUserThingsBoardDashboard(currentUser.client_id) || storedDashboard;
    } catch (syncError) {
      if (!storedDashboard?.dashboardUrl) throw syncError;
      console.error("Tracking dashboard sync failed; returning stored link:", syncError.response?.data || syncError.message);
    }
    res.json({
      dashboardUrl:     trackingDashboard?.dashboardUrl     || null,
      dashboardId:      trackingDashboard?.dashboardId      || null,
      publicCustomerId: trackingDashboard?.publicCustomerId || null,
      deviceCount:      trackingDashboard?.deviceCount      ?? null,
    });
  } catch (err) {
    console.error("Failed to fetch tracking dashboard link:", err.response?.data || err.message);
    res.status(500).json({ error: "Failed to fetch tracking dashboard link" });
  }
};

// ✅ ONLINE VEHICLES
exports.getOnlineVehicles = async (req, res) => {
  try {
    const token   = await getToken();
    const devices = await getScopedThingsBoardDevices(token, req.currentUser);
    const keys    = "driver_name,trip_status,speed";
    const results = await Promise.all(
      devices.map(async (device) => {
        const deviceId = device.id.id;
        const [telemetryRes, attributesRes] = await Promise.all([
          axios.get(
            `${TB_URL}/api/plugins/telemetry/DEVICE/${deviceId}/values/timeseries?keys=${keys}`,
            { headers: { "X-Authorization": `Bearer ${token}` } }
          ).catch(() => ({ data: {} })),
          axios.get(
            `${TB_URL}/api/plugins/telemetry/DEVICE/${deviceId}/values/attributes`,
            { headers: { "X-Authorization": `Bearer ${token}` } }
          ).catch(() => ({ data: [] }))
        ]);

        const data = telemetryRes.data;
        const attrs = Array.isArray(attributesRes.data) ? attributesRes.data : [];
        const activeAttr = attrs.find(attr => attr.key === 'active');
        const isActive = activeAttr ? activeAttr.value === true : true;

        const tripStatus = isActive ? normalizeStatus(data.trip_status?.[0]?.value) : "inactive";

        return {
          tripStatus,
          driverName: data.driver_name?.[0]?.value || null,
          speed:      data.speed?.[0]?.value       || null,
        };
      })
    );
    const onlineCount = results.filter(
      (v) => v.driverName !== null && MOVING_STATUSES.has(v.tripStatus)
    ).length;
    res.json({ onlineVehicles: onlineCount });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: "Failed to fetch online vehicles" });
  }
};

// ✅ IDLE VEHICLES
exports.getIdleVehicles = async (req, res) => {
  try {
    const token   = await getToken();
    const devices = await getScopedThingsBoardDevices(token, req.currentUser);
    const keys    = "driver_name,trip_status,speed";
    const results = await Promise.all(
      devices.map(async (device) => {
        const deviceId = device.id.id;
        const [telemetryRes, attributesRes] = await Promise.all([
          axios.get(
            `${TB_URL}/api/plugins/telemetry/DEVICE/${deviceId}/values/timeseries?keys=${keys}`,
            { headers: { "X-Authorization": `Bearer ${token}` } }
          ).catch(() => ({ data: {} })),
          axios.get(
            `${TB_URL}/api/plugins/telemetry/DEVICE/${deviceId}/values/attributes`,
            { headers: { "X-Authorization": `Bearer ${token}` } }
          ).catch(() => ({ data: [] }))
        ]);

        const data = telemetryRes.data;
        const attrs = Array.isArray(attributesRes.data) ? attributesRes.data : [];
        const activeAttr = attrs.find(attr => attr.key === 'active');
        const isActive = activeAttr ? activeAttr.value === true : true;

        const tripStatus = isActive ? normalizeStatus(data.trip_status?.[0]?.value) : "inactive";

        return {
          tripStatus,
          driverName: data.driver_name?.[0]?.value || null,
        };
      })
    );
    const idleCount = results.filter(
      (v) => v.driverName !== null && IDLE_STATUSES.has(v.tripStatus)
    ).length;
    res.json({ idleVehicles: idleCount });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: "Failed to fetch idle vehicles" });
  }
};

// ✅ VEHICLES OVERVIEW
exports.getVehiclesOverview = async (req, res) => {
  try {
    const token   = await getToken();
    const devices = await getScopedThingsBoardDevices(token, req.currentUser);
    const keys    =
      "vehicle_id,driver_name,trip_status,speed,seatbelt_status,drowsiness_score,overspeed,mobile_usage,distraction_status,smoking_status,front_camera,rear_camera";
    const results = await Promise.all(
      devices.map(async (device) => {
        const deviceId     = device.id.id;
        const [telemetryRes, attributesRes] = await Promise.all([
          axios.get(
            `${TB_URL}/api/plugins/telemetry/DEVICE/${deviceId}/values/timeseries?keys=${keys}`,
            { headers: { "X-Authorization": `Bearer ${token}` } }
          ).catch(() => ({ data: {} })),
          axios.get(
            `${TB_URL}/api/plugins/telemetry/DEVICE/${deviceId}/values/attributes`,
            { headers: { "X-Authorization": `Bearer ${token}` } }
          ).catch(() => ({ data: [] }))
        ]);

        const data = telemetryRes.data;
        if (!Object.keys(data).length) return null;

        const attrs = Array.isArray(attributesRes.data) ? attributesRes.data : [];
        const activeAttr = attrs.find(attr => attr.key === 'active');
        const isActive = activeAttr ? activeAttr.value === true : true;

        const tripStatus = isActive ? normalizeStatus(data.trip_status?.[0]?.value) : "inactive";

        return {
          vehicleId:         data.vehicle_id?.[0]?.value         || device.name,
          driverName:        data.driver_name?.[0]?.value        || null,
          tripStatus:        tripStatus,
          speed:             data.speed?.[0]?.value              || null,
          seatbeltStatus:    normalizeStatus(data.seatbelt_status?.[0]?.value),
          drowsinessScore:   data.drowsiness_score?.[0]?.value   || null,
          overspeed:         data.overspeed?.[0]?.value          || null,
          mobileUsage:       data.mobile_usage?.[0]?.value       || null,
          distractionStatus: normalizeStatus(data.distraction_status?.[0]?.value),
          smokingStatus:     normalizeStatus(data.smoking_status?.[0]?.value),
          frontCamera:       data.front_camera?.[0]?.value       || null,
          rearCamera:        data.rear_camera?.[0]?.value        || null,
        };
      })
    );
    res.json(results.filter(Boolean));
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: "Failed to fetch vehicles overview" });
  }
};

// ✅ ACTIVE ALARMS (last 60 mins — for dashboard table)
exports.getActiveAlarms = async (req, res) => {
  try {
    const role    = String(req.currentUser?.role || "").toLowerCase();
    let assignedDeviceIds = null;
    if (role === "user" || role === "client") {
      assignedDeviceIds = await getAssignedThingsBoardDeviceIds(req.currentUser.client_id);
    } else if (role === "admin") {
      assignedDeviceIds = await getOrganizationDeviceIds(req.currentUser.client_id);
    }

    // ── 1. ThingsBoard recent alarms ──────────────────────────
    const alarms = cachedRecentAlarms.filter((alarm) => {
      if (!assignedDeviceIds) return true;
      return assignedDeviceIds.has(alarm.originator?.id);
    });

    const tbAlarmsFormatted = alarms.map((alarm) => ({ 
      id:        alarm.id.id,
      type:      alarm.type,
      severity:  alarm.severity,
      status:    normalizeStatus(alarm.status, "unknown"),
      vehicle:   alarm.originatorName,
      startTime: new Date(alarm.startTs).toLocaleString(),
      rawTime:   alarm.startTs,
    }));

    // ── 2. Internal route deviation alerts (unresolved) ───────
    let deviationQuery  = `
      SELECT id, vehicle_id, alert_type, description, lat, lng, alerted_at
      FROM trip_alerts
      WHERE is_resolved = false`;
    let deviationParams = [];

    if (assignedDeviceIds) {
      if (assignedDeviceIds.size === 0) {
        deviationQuery += ` AND false`;
      } else {
        let mappingQuery;
        let mappingParams;
        if (role === "admin") {
          mappingQuery = `
            SELECT v.registration_no
            FROM device_tb_mapping dtm
            JOIN devices d ON d.device_id = dtm.device_id
            JOIN admin_associations aa ON aa.device_id = d.id
            JOIN vehicles v ON v.id = aa.vehicle_id
            WHERE dtm.thingsboard_device_id = ANY($1)
              AND dtm.admin_id = $2`;
          mappingParams = [Array.from(assignedDeviceIds), req.currentUser.client_id];
        } else {
          mappingQuery = `
            SELECT v.registration_no
            FROM device_tb_mapping dtm
            JOIN devices d ON d.device_id = dtm.device_id
            JOIN admin_associations aa ON aa.device_id = d.id
            JOIN vehicles v ON v.id = aa.vehicle_id
            WHERE dtm.thingsboard_device_id = ANY($1)
              AND dtm.associated_user_id = $2`;
          mappingParams = [Array.from(assignedDeviceIds), req.currentUser.client_id];
        }
        const mappingResult = await pool.query(mappingQuery, mappingParams);
        const assignedVehicleIds = mappingResult.rows.map((r) => r.registration_no);
        if (assignedVehicleIds.length > 0) {
          deviationQuery  += ` AND vehicle_id = ANY($1)`;
          deviationParams  = [assignedVehicleIds];
        } else {
          deviationQuery += ` AND false`;
        }
      }
    }

    const deviationRes    = await pool.query(deviationQuery, deviationParams);
    const deviationAlarms = deviationRes.rows.map((alert) => ({
      id:          `ta-${alert.id}`,
      type:        alert.alert_type,
      severity:    "WARNING",
      status:      "active_unack",
      vehicle:     alert.vehicle_id,
      startTime:   new Date(alert.alerted_at).toLocaleString(),
      rawTime:     new Date(alert.alerted_at).getTime(),
    }));

    // ── 3. Merge & Sort by rawTime descending ──────────────────
    const merged = [...tbAlarmsFormatted, ...deviationAlarms].sort((a, b) => b.rawTime - a.rawTime);
    const finalAlarms = merged.map(({ rawTime, ...rest }) => rest);

    res.json({ totalAlarms: finalAlarms.length, alarms: finalAlarms });
  } catch (err) {
    console.error("ALARM ERROR:", err.message);
    res.status(500).json({ error: "Failed to fetch alarms" });
  }
};

// ✅ NOTIFICATIONS — ThingsBoard full history + internal trip alerts merged
//    Active/unacked alarms fetched first so they always appear at the top
exports.getNotifications = async (req, res) => {
  try {
    const page     = parseInt(req.query.page)     || 0;
    const pageSize = parseInt(req.query.pageSize) || 50;

    const role  = String(req.currentUser?.role || "").toLowerCase();
    let assignedDeviceIds = null;
    if (role === "user" || role === "client") {
      assignedDeviceIds = await getAssignedThingsBoardDeviceIds(req.currentUser.client_id);
    } else if (role === "admin") {
      assignedDeviceIds = await getOrganizationDeviceIds(req.currentUser.client_id);
    }

    // ── 1. ThingsBoard: get active-unacked + all from cache ───
    const activeAlarms = cachedActiveAlarms.filter(a => normalizeStatus(a.status) === 'active_unack');
    const allAlarms = cachedAllAlarms;

    // Merge, deduplicate by id — active ones first
    const seen = new Set();
    const tbAlarms = [...activeAlarms, ...allAlarms]
      .filter((alarm) => {
        if (seen.has(alarm.id.id)) return false;
        seen.add(alarm.id.id);
        if (!assignedDeviceIds) return true;
        return assignedDeviceIds.has(alarm.originator?.id);
      })
      .map((alarm) => ({
        source:       "thingsboard",
        id:           alarm.id.id,
        type:         alarm.type,
        severity:     alarm.severity,
        status:       normalizeStatus(alarm.status, "unknown"),
        vehicle:      alarm.originatorName,
        acknowledged: alarm.acknowledged,
        cleared:      alarm.cleared,
        startTime:    alarm.startTs,
        endTime:      alarm.endTs || null,
      }));

    // ── 2. Internal trip_alerts (route deviations) ───────────────
    let tripAlertsQuery  = `
      SELECT id, vehicle_id, alert_type, description,
             lat, lng, is_resolved, alerted_at
      FROM trip_alerts
      ORDER BY alerted_at DESC
      LIMIT $1 OFFSET $2`;
    let tripAlertsParams = [pageSize, page * pageSize];

    if (assignedDeviceIds && assignedDeviceIds.size > 0) {
      let mappingQuery;
      let mappingParams;
      if (role === "admin") {
        mappingQuery = `
          SELECT v.registration_no
          FROM device_tb_mapping dtm
          JOIN devices d ON d.device_id = dtm.device_id
          JOIN admin_associations aa ON aa.device_id = d.id
          JOIN vehicles v ON v.id = aa.vehicle_id
          WHERE dtm.thingsboard_device_id = ANY($1)
            AND dtm.admin_id = $2`;
        mappingParams = [Array.from(assignedDeviceIds), req.currentUser.client_id];
      } else {
        mappingQuery = `
          SELECT v.registration_no
          FROM device_tb_mapping dtm
          JOIN devices d ON d.device_id = dtm.device_id
          JOIN admin_associations aa ON aa.device_id = d.id
          JOIN vehicles v ON v.id = aa.vehicle_id
          WHERE dtm.thingsboard_device_id = ANY($1)
            AND dtm.associated_user_id = $2`;
        mappingParams = [Array.from(assignedDeviceIds), req.currentUser.client_id];
      }
      const mappingResult = await pool.query(mappingQuery, mappingParams);
      const assignedVehicleIds = mappingResult.rows.map((r) => r.registration_no);
      if (assignedVehicleIds.length > 0) {
        tripAlertsQuery  = `
          SELECT id, vehicle_id, alert_type, description,
                 lat, lng, is_resolved, alerted_at
          FROM trip_alerts
          WHERE vehicle_id = ANY($3)
           ORDER BY alerted_at DESC
           LIMIT $1 OFFSET $2`;
        tripAlertsParams = [pageSize, page * pageSize, assignedVehicleIds];
      } else {
        tripAlertsQuery = `
          SELECT id, vehicle_id, alert_type, description,
                 lat, lng, is_resolved, alerted_at
          FROM trip_alerts
          WHERE false
          ORDER BY alerted_at DESC
          LIMIT $1 OFFSET $2`;
      }
    }

    const tripAlertsRes = await pool.query(tripAlertsQuery, tripAlertsParams);
    const tripAlerts    = tripAlertsRes.rows.map((alert) => ({
      source:      "internal",
      id:          `ta-${alert.id}`,
      type:        alert.alert_type,
      severity:    alert.is_resolved ? "INFO" : "WARNING",
      status:      alert.is_resolved ? "resolved" : "active_unack",
      vehicle:     alert.vehicle_id,
      description: alert.description,
      lat:         alert.lat,
      lng:         alert.lng,
      startTime:   new Date(alert.alerted_at).getTime(),
      endTime:     null,
    }));

    // ── 3. Merge: active TB first, then rest sorted by time ──────
    const activeTb   = tbAlarms.filter(n => n.status === 'active_unack');
    const inactiveTb = tbAlarms.filter(n => n.status !== 'active_unack');
    const activeInternal   = tripAlerts.filter(n => n.status === 'active_unack');
    const inactiveInternal = tripAlerts.filter(n => n.status !== 'active_unack');

    const notifications = [
      ...activeTb,
      ...activeInternal,
      ...[...inactiveTb, ...inactiveInternal].sort((a, b) => b.startTime - a.startTime),
    ];

    const unreadCount = notifications.filter(n => n.status === 'active_unack').length;

    res.json({
      total: notifications.length,
      unreadCount,
      page,
      pageSize,
      notifications,
    });
  } catch (err) {
    console.error("NOTIFICATIONS ERROR:", err.response?.data || err.message);
    res.status(500).json({ error: "Failed to fetch notifications" });
  }
};

// ✅ POLLING — save telemetry to DB and emit via socket
let io;
let telemetryPollInProgress = false;
let telemetryPollTimer = null;
const configuredTelemetryPollIntervalMs = Number(process.env.TELEMETRY_POLL_INTERVAL_MS);
const TELEMETRY_POLL_INTERVAL_MS = Number.isFinite(configuredTelemetryPollIntervalMs)
  && configuredTelemetryPollIntervalMs >= 1000
  ? configuredTelemetryPollIntervalMs
  : 7000;

// Background Alarms Cache
let cachedActiveAlarms = [];
let cachedRecentAlarms = [];
let cachedAllAlarms = [];

const pollAlarms = async (token) => {
  try {
    const endTime = Date.now();
    const startTime = endTime - 60 * 60 * 1000;

    const [activeRes, recentRes, allRes] = await Promise.all([
      axios.get(`${TB_URL}/api/v2/alarms?pageSize=100&page=0&statusList=ACTIVE`, {
        headers: { "X-Authorization": `Bearer ${token}` }
      }).catch(() => null),
      axios.get(`${TB_URL}/api/v2/alarms?pageSize=100&page=0&sortProperty=createdTime&sortOrder=DESC&startTime=${startTime}&endTime=${endTime}`, {
        headers: { "X-Authorization": `Bearer ${token}` }
      }).catch(() => null),
      axios.get(`${TB_URL}/api/v2/alarms?pageSize=100&page=0&sortProperty=createdTime&sortOrder=DESC`, {
        headers: { "X-Authorization": `Bearer ${token}` }
      }).catch(() => null)
    ]);

    if (activeRes && activeRes.data) {
      cachedActiveAlarms = activeRes.data.data || [];
    }
    if (recentRes && recentRes.data) {
      cachedRecentAlarms = recentRes.data.data || [];
    }
    if (allRes && allRes.data) {
      cachedAllAlarms = allRes.data.data || [];
    }
  } catch (err) {
    console.error("Background alarm poll error:", err.message);
  }
};

exports.setIO = (socketIO) => { io = socketIO; };

const pollAndSaveTelemetry = async () => {
  if (telemetryPollInProgress) {
    console.warn("Telemetry poll skipped: previous poll is still running");
    return;
  }

  telemetryPollInProgress = true;

  try {
    const token = await getToken();
    await pollAlarms(token);
    const devicesRes = await axios.get(
      `${TB_URL}/api/customer/b43b0090-ea34-11f0-9b1a-b7035ad5e55f/devices?pageSize=100&page=0`,
      { headers: { "X-Authorization": `Bearer ${token}` } }
    );
    const devices = devicesRes.data.data;
    const keys    = "lat,lng,speed,vehicle_id,driver_name,trip_status,engine_rpm,overspeed";

    const chunks = chunkArray(devices, 15);
    for (const chunk of chunks) {
      await Promise.all(
        chunk.map(async (device) => {
          try {
            const telemetryRes = await axios.get(
              `${TB_URL}/api/plugins/telemetry/DEVICE/${device.id.id}/values/timeseries?keys=${keys}`,
              { headers: { "X-Authorization": `Bearer ${token}` } }
            );
            const d           = telemetryRes.data;
            const lat         = d.lat?.[0]?.value;
            const lng         = d.lng?.[0]?.value;
            const driver_name = d.driver_name?.[0]?.value || null;

            if (!lat || !lng || !driver_name) return;

            const vehicle_id  = d.vehicle_id?.[0]?.value || device.name;
            const speed       = d.speed?.[0]?.value      || 0;
            const trip_status = normalizeStatus(d.trip_status?.[0]?.value);
            const engine_rpm  = d.engine_rpm?.[0]?.value  || null;
            const overspeed   = d.overspeed?.[0]?.value   || null;

            await processTelemetryData({
              vehicle_id,
              driver_name,
              lat,
              lng,
              speed,
              trip_status,
              engine_rpm,
              overspeed
            }, io);
          } catch (deviceError) {
            console.error(`Failed to poll telemetry for device ${device.name || device.id?.id}:`, deviceError);
          }
        })
      );
    }
    console.log("✅ Telemetry polled and saved");
  } catch (err) {
    console.error("Polling error:", err.message);
  } finally {
    telemetryPollInProgress = false;
  }
};

// Poll every 5 seconds by default. Set TELEMETRY_POLL_INTERVAL_MS to tune it.
exports.startPolling = (socketIO) => {
  io = socketIO;
  if (telemetryPollTimer) return;
  telemetryPollTimer = setInterval(pollAndSaveTelemetry, TELEMETRY_POLL_INTERVAL_MS);
};

exports.getActiveAlarmsCount = async (req, res) => {
  try {
    const role  = String(req.currentUser?.role || "").toLowerCase();
    let assignedDeviceIds = null;
    if (role === "user" || role === "client") {
      assignedDeviceIds = await getAssignedThingsBoardDeviceIds(req.currentUser.client_id);
    } else if (role === "admin") {
      assignedDeviceIds = await getOrganizationDeviceIds(req.currentUser.client_id);
    }

    // ── 1. ThingsBoard active alarms ──────────────────────────
    const tbAlarms = cachedActiveAlarms
      .filter((alarm) => !assignedDeviceIds || assignedDeviceIds.has(alarm.originator?.id))
      .map((alarm) => ({
        source:    "thingsboard",
        id:        alarm.id.id,
        type:      alarm.type,
        severity:  alarm.severity,
        status:    alarm.status,
        vehicle:   alarm.originatorName,
        startTime: new Date(alarm.startTs).toLocaleString(),
      }));

    // ── 2. Internal route deviation alerts (unresolved) ───────
    let deviationQuery  = `
      SELECT id, vehicle_id, alert_type, description, lat, lng, alerted_at
      FROM trip_alerts
      WHERE is_resolved = false`;
    let deviationParams = [];

    if (assignedDeviceIds) {
      if (assignedDeviceIds.size === 0) {
        deviationQuery += ` AND false`;
      } else {
        let mappingQuery;
        let mappingParams;
        if (role === "admin") {
          mappingQuery = `
            SELECT v.registration_no
            FROM device_tb_mapping dtm
            JOIN devices d ON d.device_id = dtm.device_id
            JOIN admin_associations aa ON aa.device_id = d.id
            JOIN vehicles v ON v.id = aa.vehicle_id
            WHERE dtm.thingsboard_device_id = ANY($1)
              AND dtm.admin_id = $2`;
          mappingParams = [Array.from(assignedDeviceIds), req.currentUser.client_id];
        } else {
          mappingQuery = `
            SELECT v.registration_no
            FROM device_tb_mapping dtm
            JOIN devices d ON d.device_id = dtm.device_id
            JOIN admin_associations aa ON aa.device_id = d.id
            JOIN vehicles v ON v.id = aa.vehicle_id
            WHERE dtm.thingsboard_device_id = ANY($1)
              AND dtm.associated_user_id = $2`;
          mappingParams = [Array.from(assignedDeviceIds), req.currentUser.client_id];
        }
        const mappingResult = await pool.query(mappingQuery, mappingParams);
        const assignedVehicleIds = mappingResult.rows.map((r) => r.registration_no);
        if (assignedVehicleIds.length > 0) {
          deviationQuery  += ` AND vehicle_id = ANY($1)`;
          deviationParams  = [assignedVehicleIds];
        } else {
          deviationQuery += ` AND false`;
        }
      }
    }

    const deviationRes    = await pool.query(deviationQuery, deviationParams);
    const deviationAlarms = deviationRes.rows.map((alert) => ({
      source:      "internal",
      id:          `ta-${alert.id}`,
      type:        alert.alert_type,
      severity:    "WARNING",
      status:      "ACTIVE",
      vehicle:     alert.vehicle_id,
      description: alert.description,
      lat:         alert.lat,
      lng:         alert.lng,
      startTime:   new Date(alert.alerted_at).toLocaleString(),
    }));

    // ── 3. Merge ───────────────────────────────────────────────
    const alarms = [...tbAlarms, ...deviationAlarms];

    res.json({
      totalAlarms: alarms.length,
      alarms,
    });
  } catch (err) {
    console.error("ALARM ERROR:", err.response?.data || err.message);
    res.status(500).json({ error: "Failed to fetch alarms" });
  }
};

// ✅ SUPER ADMIN ANALYTICS
exports.getSuperAdminAnalytics = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role || "").toLowerCase();
  if (role !== "superadmin") {
    return res.status(403).json({ message: "Access denied: Super Admin only" });
  }

  try {
    const totalOrgsRes = await pool.query(
      `SELECT COUNT(DISTINCT org_id) AS count FROM userdetail WHERE org_id IS NOT NULL`
    );
    const totalUsersRes = await pool.query(
      `SELECT COUNT(*) AS count FROM userdetail`
    );
    const totalDevicesRes = await pool.query(
      `SELECT COUNT(*) AS count FROM devices`
    );
    const totalVehiclesRes = await pool.query(
      `SELECT COUNT(*) AS count FROM vehicles`
    );
    const totalDriversRes = await pool.query(
      `SELECT COUNT(*) AS count FROM drivers`
    );

    const breakdownRes = await pool.query(
      `SELECT
         o.org_id,
         COALESCE(owner.full_name, 'Unknown Organization') AS owner_name,
         owner.username AS owner_username,
         owner.created_at AS created_at,
         (SELECT COUNT(*) FROM userdetail u WHERE u.org_id = o.org_id) AS user_count,
         (SELECT COUNT(*) FROM device_tb_mapping dtm WHERE dtm.admin_id IN (SELECT client_id FROM userdetail WHERE org_id = o.org_id)) AS device_count,
         (SELECT COUNT(*) FROM vehicles v WHERE v.org_id = o.org_id) AS vehicle_count,
         (SELECT COUNT(*) FROM drivers d WHERE d.org_id = o.org_id) AS driver_count
       FROM (
         SELECT DISTINCT org_id FROM userdetail WHERE org_id IS NOT NULL
       ) o
       LEFT JOIN userdetail owner ON owner.client_id = o.org_id
       ORDER BY o.org_id ASC`
    );

    res.json({
      summary: {
        totalOrganizations: parseInt(totalOrgsRes.rows[0]?.count || 0, 10),
        totalUsers: parseInt(totalUsersRes.rows[0]?.count || 0, 10),
        totalDevices: parseInt(totalDevicesRes.rows[0]?.count || 0, 10),
        totalVehicles: parseInt(totalVehiclesRes.rows[0]?.count || 0, 10),
        totalDrivers: parseInt(totalDriversRes.rows[0]?.count || 0, 10),
      },
      organizations: breakdownRes.rows.map(row => ({
        orgId: row.org_id,
        ownerName: row.owner_name,
        ownerUsername: row.owner_username,
        createdAt: row.created_at,
        userCount: parseInt(row.user_count || 0, 10),
        deviceCount: parseInt(row.device_count || 0, 10),
        vehicleCount: parseInt(row.vehicle_count || 0, 10),
        driverCount: parseInt(row.driver_count || 0, 10),
      })),
    });
  } catch (err) {
    console.error("Super Admin Analytics Error:", err.message);
    res.status(500).json({ error: "Failed to fetch analytics data" });
  }
};