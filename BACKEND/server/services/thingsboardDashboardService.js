const fs = require("fs");
const path = require("path");
const axios = require("axios");
const pool = require("../config/db");

const ALL_VEHICLES_ALIAS_ID = "ea78fdc6-2d74-54a6-1cc1-a2af403e1688";
const ACTIVE_ALARM_VEHICLES_ALIAS_ID = "d3faf549-95b8-fa23-fb96-3ad86c2382cf";
const dashboardTemplatePath = path.resolve(__dirname, "..", "automation", "optifleet.json");

let cachedToken = null;
let cachedTokenExpiry = null;
let schemaReady = false;

const ensureDashboardSchema = async () => {
  if (schemaReady) return;

  await pool.query(`
    ALTER TABLE userdetail
    ADD COLUMN IF NOT EXISTS thingsboard_dashboard_id TEXT,
    ADD COLUMN IF NOT EXISTS thingsboard_dashboard_url TEXT,
    ADD COLUMN IF NOT EXISTS thingsboard_public_customer_id TEXT,
    ADD COLUMN IF NOT EXISTS thingsboard_dashboard_updated_at TIMESTAMP WITHOUT TIME ZONE
  `);

  schemaReady = true;
};

const getThingsBoardBaseUrl = () => {
  const baseUrl = process.env.TB_URL;
  if (!baseUrl) throw new Error("TB_URL is not configured");
  return baseUrl.replace(/\/+$/, "");
};

const getThingsBoardToken = async () => {
  if (cachedToken && cachedTokenExpiry && Date.now() < cachedTokenExpiry - 60000) {
    return cachedToken;
  }

  const baseUrl = getThingsBoardBaseUrl();
  if (!process.env.TB_USERNAME || !process.env.TB_PASSWORD) {
    throw new Error("ThingsBoard credentials are not configured");
  }

  const response = await axios.post(`${baseUrl}/api/auth/login`, {
    username: process.env.TB_USERNAME,
    password: process.env.TB_PASSWORD,
  });

  cachedToken = response.data.token;
  const payload = JSON.parse(Buffer.from(cachedToken.split(".")[1], "base64").toString());
  cachedTokenExpiry = payload.exp * 1000;
  return cachedToken;
};

const getThingsBoardHeaders = async () => ({
  "X-Authorization": `Bearer ${await getThingsBoardToken()}`,
});

const loadDashboardTemplate = () => {
  const dashboard = JSON.parse(fs.readFileSync(dashboardTemplatePath, "utf8"));
  delete dashboard.id;
  delete dashboard.createdTime;
  return dashboard;
};

const getUser = async (clientId) => {
  const result = await pool.query(
    `SELECT client_id, full_name, username, role, org_id,
            thingsboard_dashboard_id,
            thingsboard_dashboard_url,
            thingsboard_public_customer_id
     FROM userdetail
     WHERE client_id = $1`,
    [clientId]
  );
  return result.rows[0] || null;
};

const getUserDeviceIds = async (user) => {
  if (!user) return [];
  const role = String(user.role || "").toLowerCase();
  
  if (role === "superadmin") {
    const result = await pool.query(
      `SELECT thingsboard_device_id
       FROM device_tb_mapping
       WHERE thingsboard_device_id IS NOT NULL
       ORDER BY created_at ASC`
    );
    return result.rows.map((row) => row.thingsboard_device_id);
  } else if (role === "admin") {
    // Get all devices assigned to this admin only
    const result = await pool.query(
      `SELECT thingsboard_device_id
       FROM device_tb_mapping
       WHERE admin_id = $1
         AND thingsboard_device_id IS NOT NULL
       ORDER BY created_at ASC`,
      [user.client_id]
    );
    return result.rows.map((row) => row.thingsboard_device_id);
  } else {
    // Standard user: only assigned devices
    const result = await pool.query(
      `SELECT thingsboard_device_id
       FROM device_tb_mapping
       WHERE associated_user_id = $1
         AND thingsboard_device_id IS NOT NULL
       ORDER BY created_at ASC`,
      [user.client_id]
    );
    return result.rows.map((row) => row.thingsboard_device_id);
  }
};

const setDashboardDeviceAlias = (dashboard, deviceIds) => {
  const alias = dashboard?.configuration?.entityAliases?.[ALL_VEHICLES_ALIAS_ID];
  if (!alias?.filter) {
    throw new Error("Dashboard template is missing the All Vehicles entity alias");
  }

  alias.filter.type = "entityList";
  alias.filter.resolveMultiple = true;
  alias.filter.entityType = "DEVICE";
  alias.filter.entityList = deviceIds && deviceIds.length > 0
    ? deviceIds
    : ["00000000-0000-0000-0000-000000000000"];

  const alarmAlias = dashboard?.configuration?.entityAliases?.[ACTIVE_ALARM_VEHICLES_ALIAS_ID];
  if (alarmAlias && alarmAlias.filter) {
    alarmAlias.filter.type = "entityList";
    alarmAlias.filter.resolveMultiple = true;
    alarmAlias.filter.entityType = "DEVICE";
    alarmAlias.filter.entityList = deviceIds && deviceIds.length > 0
      ? deviceIds
      : ["00000000-0000-0000-0000-000000000000"];
  }
};

const buildDashboardTitle = (user) => {
  const name = user.full_name?.trim() || user.username || `User ${user.client_id}`;
  return `OptiFleet - ${name}`;
};

const extractId = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value.id === "string") return value.id;
  if (value.id?.id) return value.id.id;
  return null;
};

const buildPublicDashboardUrl = (dashboardId, publicCustomerId) => {
  const baseUrl = getThingsBoardBaseUrl();
  return publicCustomerId
    ? `${baseUrl}/dashboard/${dashboardId}?publicId=${publicCustomerId}`
    : `${baseUrl}/dashboard/${dashboardId}`;
};

const makeDashboardPublic = async (dashboardId) => {
  const baseUrl = getThingsBoardBaseUrl();
  const headers = await getThingsBoardHeaders();
  const response = await axios.post(
    `${baseUrl}/api/customer/public/dashboard/${dashboardId}`,
    null,
    { headers }
  );

  const publicCustomerId =
    extractId(response.data?.assignedCustomerId) ||
    extractId(response.data?.customerId) ||
    extractId(response.data?.publicCustomerId) ||
    extractId(response.data?.assignedCustomers?.[0]?.customerId);

  return {
    publicCustomerId,
    publicUrl: buildPublicDashboardUrl(dashboardId, publicCustomerId),
  };
};

const makeDevicePublic = async (deviceId) => {
  try {
    const baseUrl = getThingsBoardBaseUrl();
    const headers = await getThingsBoardHeaders();
    const response = await axios.post(
      `${baseUrl}/api/customer/public/device/${deviceId}`,
      null,
      { headers }
    );

    return {
      deviceId,
      publicCustomerId:
        extractId(response.data?.assignedCustomerId) ||
        extractId(response.data?.customerId) ||
        extractId(response.data?.publicCustomerId),
    };
  } catch (error) {
    console.warn(`⚠️ Failed to make device ${deviceId} public:`, error.response?.data || error.message);
    return {
      deviceId,
      publicCustomerId: null,
      error: error.message
    };
  }
};

const makeDevicesPublic = async (deviceIds) => {
  const results = [];

  for (const deviceId of deviceIds) {
    results.push(await makeDevicePublic(deviceId));
  }

  return results;
};

const saveDashboard = async (dashboard) => {
  const baseUrl = getThingsBoardBaseUrl();
  const headers = await getThingsBoardHeaders();
  const response = await axios.post(`${baseUrl}/api/dashboard`, dashboard, { headers });
  return response.data;
};

const loadExistingDashboard = async (dashboardId) => {
  const baseUrl = getThingsBoardBaseUrl();
  const headers = await getThingsBoardHeaders();
  const response = await axios.get(`${baseUrl}/api/dashboard/${dashboardId}`, { headers });
  return response.data;
};

const storeDashboardLink = async (clientId, dashboardId, publicUrl, publicCustomerId) => {
  await pool.query(
    `UPDATE userdetail
     SET thingsboard_dashboard_id = $1,
         thingsboard_dashboard_url = $2,
         thingsboard_public_customer_id = $3,
         thingsboard_dashboard_updated_at = NOW()
     WHERE client_id = $4`,
    [dashboardId, publicUrl, publicCustomerId || null, clientId]
  );
};

const syncUserThingsBoardDashboard = async (clientId) => {
  if (!clientId) return null;

  await ensureDashboardSchema();

  const user = await getUser(clientId);
  if (!user) throw new Error(`User ${clientId} not found`);

  const deviceIds = await getUserDeviceIds(user);
  if (!deviceIds.length && !user.thingsboard_dashboard_id) {
    return null;
  }

  const publicDevices = await makeDevicesPublic(deviceIds);

  let dashboard;
  if (user.thingsboard_dashboard_id) {
    try {
      dashboard = await loadExistingDashboard(user.thingsboard_dashboard_id);
    } catch (error) {
      dashboard = loadDashboardTemplate();
      dashboard.title = buildDashboardTitle(user);
      dashboard.name = buildDashboardTitle(user);
    }
  } else {
    dashboard = loadDashboardTemplate();
    dashboard.title = buildDashboardTitle(user);
    dashboard.name = buildDashboardTitle(user);
  }

  setDashboardDeviceAlias(dashboard, deviceIds);

  const savedDashboard = await saveDashboard(dashboard);
  const dashboardId = extractId(savedDashboard.id);
  if (!dashboardId) throw new Error("ThingsBoard did not return a dashboard id");

  const { publicUrl, publicCustomerId } = await makeDashboardPublic(dashboardId);
  await storeDashboardLink(clientId, dashboardId, publicUrl, publicCustomerId);

  return {
    dashboardId,
    dashboardUrl: publicUrl,
    publicCustomerId,
    publicDevices,
    deviceCount: deviceIds.length,
  };
};

const getUserTrackingDashboard = async (clientId) => {
  await ensureDashboardSchema();

  const user = await getUser(clientId);
  if (!user) return null;

  return {
    dashboardId: user.thingsboard_dashboard_id,
    dashboardUrl: user.thingsboard_dashboard_url,
    publicCustomerId: user.thingsboard_public_customer_id,
  };
};

module.exports = {
  ensureDashboardSchema,
  syncUserThingsBoardDashboard,
  getUserTrackingDashboard,
};
