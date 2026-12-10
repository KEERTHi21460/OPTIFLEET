const pool = require("../config/db");
const path = require("path");
const fs = require("fs");
const axios = require("axios");
const { syncUserThingsBoardDashboard } = require("../services/thingsboardDashboardService");
const {
  workbookToObjects,
  toBooleanStatus,
  toOptionalInteger,
  cleanText,
  compactText,
  digitsOnly,
} = require("../services/excelImportService");

const { runThingsBoardDeviceCreation } = require("../deviceaddition/deviceCreationHelper");
let cachedTbToken = null;
let cachedTbTokenExpiry = null;

let deviceSchemaReady = false;
const DEVICE_SILENCE_THRESHOLDS = new Set([1, 3, 7, 30]);

const ensureDeviceSchema = async () => {
  if (deviceSchemaReady) return;

  await pool.query(`
    ALTER TABLE userdetail
    ADD COLUMN IF NOT EXISTS created_by_admin_id INTEGER
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS device_tb_mapping (
      id BIGSERIAL PRIMARY KEY,
      imei_number VARCHAR(20) NOT NULL UNIQUE,
      device_id VARCHAR(50) NOT NULL UNIQUE,
      associated_user_id INTEGER REFERENCES userdetail(client_id),
      admin_id INTEGER NOT NULL REFERENCES userdetail(client_id),
      thingsboard_device_id VARCHAR(100) NOT NULL UNIQUE,
      tb_access_token TEXT NOT NULL,
      created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    )
  `);

  await pool.query(`ALTER TABLE device_tb_mapping ALTER COLUMN associated_user_id DROP NOT NULL`);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_device_tb_mapping_admin_id
    ON device_tb_mapping(admin_id)
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_device_tb_mapping_user_id
    ON device_tb_mapping(associated_user_id)
  `);

  await pool.query(`
    ALTER TABLE devices
    ADD COLUMN IF NOT EXISTS org_id INTEGER
  `);

  // Backfill client_id and org_id for existing devices in devices table
  await pool.query(`
    UPDATE devices d
    SET client_id = m.associated_user_id,
        org_id = COALESCE(u_assoc.org_id, u_admin.org_id)
    FROM device_tb_mapping m
    LEFT JOIN userdetail u_assoc ON u_assoc.client_id = m.associated_user_id
    LEFT JOIN userdetail u_admin ON u_admin.client_id = m.admin_id
    WHERE m.device_id = d.device_id
      AND (d.client_id IS NULL OR d.org_id IS NULL)
  `);

  deviceSchemaReady = true;
};

// --- Validation helper ---
const validate = ({ deviceId, deviceType, mobileNumber, imeiNumber, deviceModel }) => {
  if (!deviceId || !deviceType || !mobileNumber || !imeiNumber || !deviceModel)
    return "Missing required fields";

  if (!/^\d{10}$/.test(mobileNumber))
    return "Mobile number must be exactly 10 digits";

  if (!/^\d{15}$/.test(imeiNumber))
    return "IMEI number must be exactly 15 digits";

  return null;
};

// --- Duplicate error helper ---
const handleDuplicateError = (err, res) => {
  if (err.code === "23505") {
    if (err.detail?.includes("device_id"))   return res.status(400).json({ message: "Device ID already exists" });
    if (err.detail?.includes("imei_number")) return res.status(400).json({ message: "IMEI number already exists" });
  }
  return res.status(500).json({ error: err.message });
};

const getThingsBoardToken = async () => {
  if (cachedTbToken && cachedTbTokenExpiry && Date.now() < cachedTbTokenExpiry - 60000) {
    return cachedTbToken;
  }

  if (!process.env.TB_URL || !process.env.TB_USERNAME || !process.env.TB_PASSWORD) {
    throw new Error("ThingsBoard credentials are not configured");
  }

  const response = await axios.post(`${process.env.TB_URL}/api/auth/login`, {
    username: process.env.TB_USERNAME,
    password: process.env.TB_PASSWORD,
  });

  cachedTbToken = response.data.token;
  const payload = JSON.parse(Buffer.from(cachedTbToken.split(".")[1], "base64").toString());
  cachedTbTokenExpiry = payload.exp * 1000;
  return cachedTbToken;
};


const normalizeThingsBoardDeviceId = (thingsboardDeviceId) => {
  if (!thingsboardDeviceId) return null;
  if (typeof thingsboardDeviceId === "object") return thingsboardDeviceId.id || null;

  const text = String(thingsboardDeviceId).trim();
  if (!text) return null;

  try {
    const parsed = JSON.parse(text);
    return parsed?.id || parsed?.id?.id || null;
  } catch {
    return text;
  }
};

const findThingsBoardDeviceIdByName = async (deviceName, headers) => {
  if (!deviceName) return null;

  try {
    const response = await axios.get(`${process.env.TB_URL}/api/tenant/devices`, {
      headers,
      params: { deviceName },
    });

    return response.data?.id?.id || null;
  } catch (error) {
    if (error.response?.status === 404) return null;
    throw error;
  }
};

const deleteThingsBoardDevice = async (thingsboardDeviceId, deviceName) => {
  if (!process.env.TB_URL) {
    throw new Error("TB_URL is not configured");
  }

  const token = await getThingsBoardToken();
  const headers = { "X-Authorization": `Bearer ${token}` };
  const resolvedDeviceId = normalizeThingsBoardDeviceId(thingsboardDeviceId)
    || await findThingsBoardDeviceIdByName(deviceName, headers);

  if (!resolvedDeviceId) {
    return { skipped: true, reason: "No ThingsBoard device id found" };
  }

  try {
    await axios.delete(`${process.env.TB_URL}/api/device/${resolvedDeviceId}`, { headers });
    return { deleted: true, thingsboardDeviceId: resolvedDeviceId };
  } catch (error) {
    if (error.response?.status === 404) {
      return { deleted: false, alreadyDeleted: true, thingsboardDeviceId: resolvedDeviceId };
    }
    throw new Error(error.response?.data?.message || error.message || "ThingsBoard device deletion failed");
  }
};


const getAdminAssignableUser = async (userId) => {
  const result = await pool.query(
    `SELECT client_id
     FROM userdetail
     WHERE client_id = $1
       AND LOWER(COALESCE(role, '')) IN ('user', 'client')`,
    [userId]
  );
  return result.rows[0] || null;
};

const syncDashboardSafely = async (clientId) => {
  if (!clientId) return null;
  try {
    return await syncUserThingsBoardDashboard(clientId);
  } catch (error) {
    console.error(`ThingsBoard dashboard sync failed for user ${clientId}:`, error.response?.data || error.message);
    return { error: error.message };
  }
};

// CREATE DEVICE
exports.createDevice = async (req, res) => {
  const { deviceId, deviceType, mobileNumber, imeiNumber, deviceModel, status, assignedUserId } = req.body;
  const currentUser = req.currentUser || {};

  if (currentUser.role !== "admin") {
    return res.status(403).json({ message: "Only admins can create devices" });
  }

  const error = validate({ deviceId, deviceType, mobileNumber, imeiNumber, deviceModel });
  if (error) return res.status(400).json({ message: error });

  try {
    await ensureDeviceSchema();

    if (assignedUserId) {
      const assignedUser = await getAdminAssignableUser(assignedUserId);
      if (!assignedUser) {
        return res.status(400).json({ message: "Selected user is not assignable" });
      }
    }

    const duplicateCheck = await pool.query(
      `SELECT
         EXISTS(SELECT 1 FROM devices WHERE device_id = $1 OR imei_number = $2) AS device_exists,
         EXISTS(SELECT 1 FROM device_tb_mapping WHERE device_id = $1 OR imei_number = $2) AS mapping_exists`,
      [deviceId, imeiNumber]
    );

    if (duplicateCheck.rows[0].device_exists || duplicateCheck.rows[0].mapping_exists) {
      return res.status(400).json({ message: "Device ID or IMEI number already exists" });
    }

    const tbDevice = await runThingsBoardDeviceCreation(deviceId);

    const result = await pool.query(
      `INSERT INTO devices
        (device_id, device_type, mobile_number, imei_number, device_model, status, client_id, org_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [deviceId, deviceType, mobileNumber, imeiNumber, deviceModel,
       status !== undefined ? status : true, assignedUserId || null, currentUser.org_id]
    );

    await pool.query(
      `INSERT INTO device_tb_mapping
        (imei_number, device_id, associated_user_id, admin_id, thingsboard_device_id, tb_access_token)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        imeiNumber,
        deviceId,
        assignedUserId || null,
        currentUser.client_id,
        tbDevice.thingsboard_device_id,
        tbDevice.tb_access_token,
      ]
    );

    if (assignedUserId) {
      await syncDashboardSafely(assignedUserId);
    }
    const dashboardSync = await syncDashboardSafely(currentUser.client_id);

    res.status(201).json({
      message: "Device created successfully",
      device: result.rows[0],
      thingsboard_device_id: tbDevice.thingsboard_device_id,
      dashboardSync,
    });
  } catch (err) {
    console.error(err);
    handleDuplicateError(err, res);
  }
};

exports.importDevices = async (req, res) => {
  const currentUser = req.currentUser || {};

  if (currentUser.role !== "admin") {
    return res.status(403).json({ message: "Only admins can import devices" });
  }

  if (!req.file?.buffer) {
    return res.status(400).json({ message: "Excel file is required" });
  }

  try {
    await ensureDeviceSchema();

    const aliases = {
      deviceId: ["Device ID"],
      deviceType: ["Device Type"],
      mobileNumber: ["Mobile Number"],
      imeiNumber: ["IMEI Number"],
      deviceModel: ["Device Model"],
      status: ["Status", "Status Active or Inactive", "Status(Active or Inactive)"],
      assignedUserId: ["Assigned To", "Assigned User", "Assign To User", "Assigned User ID", "Client ID"],
    };
    const rows = workbookToObjects(req.file.buffer, ["devices", "device", "sheet3"], 2, aliases);

    const imported = [];
    const errors = [];

    if (!rows.length) {
      return res.status(400).json({
        message: "No device rows found in the Excel file. Keep the header row and add device rows below it.",
      });
    }

    for (const row of rows) {
      const payload = {
        deviceId: compactText(row.deviceId),
        deviceType: cleanText(row.deviceType),
        mobileNumber: digitsOnly(row.mobileNumber),
        imeiNumber: digitsOnly(row.imeiNumber),
        deviceModel: cleanText(row.deviceModel),
        status: toBooleanStatus(row.status, true),
        assignedUserId: toOptionalInteger(row.assignedUserId),
      };

      try {
        const validationError = validate(payload);
        if (validationError) throw new Error(validationError);

        if (payload.assignedUserId) {
          const assignedUser = await getAdminAssignableUser(payload.assignedUserId);
          if (!assignedUser) throw new Error("Selected user is not assignable");
        }

        const duplicateCheck = await pool.query(
          `SELECT
             EXISTS(SELECT 1 FROM devices WHERE device_id = $1 OR imei_number = $2) AS device_exists,
             EXISTS(SELECT 1 FROM device_tb_mapping WHERE device_id = $1 OR imei_number = $2) AS mapping_exists`,
          [payload.deviceId, payload.imeiNumber]
        );

        if (duplicateCheck.rows[0].device_exists || duplicateCheck.rows[0].mapping_exists) {
          throw new Error("Device ID or IMEI number already exists");
        }

        const tbDevice = await runThingsBoardDeviceCreation(payload.deviceId);
        const result = await pool.query(
          `INSERT INTO devices
            (device_id, device_type, mobile_number, imei_number, device_model, status, client_id, org_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING *`,
          [
            payload.deviceId,
            payload.deviceType,
            payload.mobileNumber,
            payload.imeiNumber,
            payload.deviceModel,
            payload.status,
            payload.assignedUserId || null,
            currentUser.org_id,
          ]
        );

        await pool.query(
          `INSERT INTO device_tb_mapping
            (imei_number, device_id, associated_user_id, admin_id, thingsboard_device_id, tb_access_token)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            payload.imeiNumber,
            payload.deviceId,
            payload.assignedUserId || null,
            currentUser.client_id,
            tbDevice.thingsboard_device_id,
            tbDevice.tb_access_token,
          ]
        );

        const dashboardSync = payload.assignedUserId
          ? await syncDashboardSafely(payload.assignedUserId)
          : null;

        imported.push({ rowNumber: row.rowNumber, device: result.rows[0], dashboardSync });
      } catch (error) {
        errors.push({ rowNumber: row.rowNumber, message: error.message });
      }
    }

    await syncDashboardSafely(currentUser.client_id);

    res.json({
      message: "Device import completed",
      importedCount: imported.length,
      errorCount: errors.length,
      imported,
      errors,
    });
  } catch (err) {
    console.error("importDevices error:", err);
    res.status(500).json({ error: err.message });
  }
};

// GET ALL DEVICES
exports.getDevices = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  try {
    await ensureDeviceSchema();
    let result;
    if (role === "superadmin") {
      result = await pool.query(
        `SELECT d.id, d.device_id, d.device_type, d.mobile_number, d.imei_number,
                d.device_model, d.status, d.created_at,
                d.client_id AS associated_user_id, m.admin_id, m.thingsboard_device_id,
                u.username AS associated_username,
                u.full_name AS associated_full_name
         FROM devices d
         LEFT JOIN device_tb_mapping m ON m.device_id = d.device_id
         LEFT JOIN userdetail u ON u.client_id = d.client_id
         ORDER BY d.created_at DESC`
      );
    } else if (role === "admin") {
      result = await pool.query(
        `SELECT d.id, d.device_id, d.device_type, d.mobile_number, d.imei_number,
                d.device_model, d.status, d.created_at,
                d.client_id AS associated_user_id, m.admin_id, m.thingsboard_device_id,
                u.username AS associated_username,
                u.full_name AS associated_full_name
         FROM devices d
         LEFT JOIN device_tb_mapping m ON m.device_id = d.device_id
         LEFT JOIN userdetail u ON u.client_id = d.client_id
         WHERE d.org_id = $1
         ORDER BY d.created_at DESC`,
        [currentUser.org_id]
      );
    } else {
      result = await pool.query(
        `SELECT d.id, d.device_id, d.device_type, d.mobile_number, d.imei_number,
                d.device_model, d.status, d.created_at,
                d.client_id AS associated_user_id, m.admin_id, m.thingsboard_device_id,
                u.username AS associated_username,
                u.full_name AS associated_full_name
         FROM devices d
         LEFT JOIN device_tb_mapping m ON m.device_id = d.device_id
         LEFT JOIN userdetail u ON u.client_id = d.client_id
         WHERE d.client_id = $1
         ORDER BY d.created_at DESC`,
        [currentUser.client_id]
      );
    }
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

// GET ADMIN REPORT FOR VEHICLES WHOSE DEVICES ARE INACTIVE OR NOT SENDING DATA
exports.getDeviceSilenceReport = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role || "").toLowerCase();
  const days = parseInt(req.query.days, 10);

  if (role !== "admin") {
    return res.status(403).json({ message: "Only admins can view this report" });
  }

  if (!DEVICE_SILENCE_THRESHOLDS.has(days)) {
    return res.status(400).json({ message: "days must be one of 1, 3, 7, or 30" });
  }

  try {
    await ensureDeviceSchema();
    const result = await pool.query(
      `SELECT
         v.id AS vehicle_id,
         v.registration_no,
         v.vehicle_make,
         v.vehicle_model,
         v.owner_name,
         v.client_id,
         u.full_name AS assigned_to_name,
         d.id AS device_row_id,
         d.device_id AS device_code,
         d.device_model,
         d.device_type,
         d.mobile_number,
         d.status AS device_status,
         vt.last_seen,
         CASE
           WHEN vt.last_seen IS NULL THEN NULL
           ELSE ROUND(EXTRACT(EPOCH FROM (NOW() - vt.last_seen)) / 86400, 2)
         END AS days_since_last_data,
         CASE
           WHEN d.status = false THEN 'Device inactive'
           WHEN vt.last_seen IS NULL THEN 'No telemetry received'
           ELSE 'No data beyond selected threshold'
         END AS issue
       FROM admin_associations aa
       JOIN vehicles v ON v.id = aa.vehicle_id
       JOIN devices d ON d.id = aa.device_id
       LEFT JOIN userdetail u ON u.client_id = v.client_id
       LEFT JOIN LATERAL (
         SELECT created_at AS last_seen
         FROM vehicle_tracking
         WHERE vehicle_id = v.registration_no
         ORDER BY created_at DESC
         LIMIT 1
       ) vt ON true
       WHERE v.org_id = $2
         AND (
           d.status = false
           OR vt.last_seen IS NULL
           OR vt.last_seen < NOW() - ($1::int * INTERVAL '1 day')
         )
       ORDER BY vt.last_seen NULLS FIRST, v.registration_no`,
      [days, currentUser.org_id]
    );

    res.json({
      days,
      total: result.rows.length,
      vehicles: result.rows,
    });
  } catch (err) {
    console.error("getDeviceSilenceReport error:", err.message);
    res.status(500).json({ error: "Failed to fetch device silence report" });
  }
};

// GET USERS FOR DEVICE ASSIGNMENT
exports.getAssignableUsers = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  if (role !== "admin" && role !== "superadmin") {
    return res.status(403).json({ message: "Only admins can assign devices to users" });
  }

  try {
    await ensureDeviceSchema();
    const result = role === "superadmin"
      ? await pool.query(
          `SELECT client_id, full_name, username, email_address, phone_number
           FROM userdetail
           WHERE LOWER(COALESCE(role, '')) IN ('user', 'client')
           ORDER BY full_name, username`
        )
      : await pool.query(
          `SELECT client_id, full_name, username, email_address, phone_number
           FROM userdetail
           WHERE LOWER(COALESCE(role, '')) IN ('user', 'client')
             AND org_id = $1
           ORDER BY full_name, username`,
          [currentUser.org_id]
        );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

// GET DEVICE COUNT
exports.getDeviceCount = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  try {
    await ensureDeviceSchema();
    let result;
    if (role === "superadmin") {
      result = await pool.query(`SELECT COUNT(*) FROM devices`);
    } else if (role === "admin") {
      result = await pool.query(
        `SELECT COUNT(*) FROM devices d
         WHERE d.org_id = $1`,
        [currentUser.org_id]
      );
    } else {
      result = await pool.query(
        `SELECT COUNT(*) FROM devices d
         WHERE d.client_id = $1`,
        [currentUser.client_id]
      );
    }
    res.json({ totalDevices: parseInt(result.rows[0].count) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch device count" });
  }
};

// GET DEVICE BY ID
exports.getDeviceById = async (req, res) => {
  const { id } = req.params;
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  try {
    await ensureDeviceSchema();
    let result;
    if (role === "superadmin") {
      result = await pool.query(
        `SELECT d.id, d.device_id, d.device_type, d.mobile_number, d.imei_number,
                d.device_model, d.status, d.created_at,
                d.client_id AS associated_user_id, m.admin_id, m.thingsboard_device_id
         FROM devices d
         LEFT JOIN device_tb_mapping m ON m.device_id = d.device_id
         WHERE d.id = $1`,
        [id]
      );
    } else if (role === "admin") {
      result = await pool.query(
        `SELECT d.id, d.device_id, d.device_type, d.mobile_number, d.imei_number,
                d.device_model, d.status, d.created_at,
                d.client_id AS associated_user_id, m.admin_id, m.thingsboard_device_id
         FROM devices d
         LEFT JOIN device_tb_mapping m ON m.device_id = d.device_id
         WHERE d.id = $1 AND d.org_id = $2`,
        [id, currentUser.org_id]
      );
    } else {
      result = await pool.query(
        `SELECT d.id, d.device_id, d.device_type, d.mobile_number, d.imei_number,
                d.device_model, d.status, d.created_at,
                d.client_id AS associated_user_id, m.admin_id, m.thingsboard_device_id
         FROM devices d
         LEFT JOIN device_tb_mapping m ON m.device_id = d.device_id
         WHERE d.id = $1 AND d.client_id = $2`,
        [id, currentUser.client_id]
      );
    }
    if (result.rows.length === 0)
      return res.status(404).json({ message: "Device not found" });

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

// UPDATE DEVICE
exports.updateDevice = async (req, res) => {
  const { id } = req.params;
  const { deviceId, deviceType, mobileNumber, imeiNumber, deviceModel, status, assignedUserId } = req.body;
  const currentUser = req.currentUser || {};
  const assignmentProvided = Object.prototype.hasOwnProperty.call(req.body, "assignedUserId");

  const error = validate({ deviceId, deviceType, mobileNumber, imeiNumber, deviceModel });
  if (error) return res.status(400).json({ message: error });

  try {
    await ensureDeviceSchema();
    const lookup = await pool.query(
      `SELECT d.device_id, m.associated_user_id, m.thingsboard_device_id
       FROM devices d
       LEFT JOIN device_tb_mapping m ON m.device_id = d.device_id
       WHERE d.id = $1
         AND (
           $2 = 'admin'
           OR m.associated_user_id = $3
         )`,
      [id, currentUser.role, currentUser.client_id]
    );

    if (lookup.rows.length === 0) {
      return res.status(404).json({ message: "Device not found" });
    }

    const oldDeviceId = lookup.rows[0].device_id;
    const dbAssignedUserId = lookup.rows[0].associated_user_id; // Current user in DB
    const newAssignedUserId = assignmentProvided
      ? (assignedUserId ? parseInt(assignedUserId) : null)
      : dbAssignedUserId;

    // Logic: If user is changing assignment, check if there is an association or active trip
    if (String(dbAssignedUserId) !== String(newAssignedUserId)) {
      const assocCheck = await pool.query("SELECT 1 FROM associations WHERE device_id = $1 LIMIT 1", [id]);
      const adminAssocCheck = await pool.query("SELECT 1 FROM admin_associations WHERE device_id = $1 LIMIT 1", [id]);
      const tripCheck = await pool.query(
        `SELECT 1 FROM trips t
         JOIN vehicles v ON v.registration_no = t.vehicle_id
         WHERE (
           v.id IN (SELECT vehicle_id FROM admin_associations WHERE device_id = $1)
           OR v.id IN (SELECT vehicle_id FROM associations WHERE device_id = $1)
         )
         AND t.status NOT IN ('Completed', 'Cancelled')
         LIMIT 1`,
        [id]
      );

      if (assocCheck.rows.length > 0 || adminAssocCheck.rows.length > 0 || tripCheck.rows.length > 0) {
        return res.status(400).json({ 
          message: "Already a association or trip has been associated to this device, please remove those and then you can edit or delete." 
        });
      }
    }

    if (currentUser.role === "admin" && newAssignedUserId) {
      const assignedUser = await getAdminAssignableUser(newAssignedUserId);
      if (!assignedUser) {
        return res.status(400).json({ message: "Selected user is not assignable" });
      }
    }

    const result = await pool.query(
      `UPDATE devices
       SET device_id=$1, device_type=$2, mobile_number=$3,
           imei_number=$4, device_model=$5, status=$6, client_id=$7
       WHERE id=$8
       RETURNING *`,
      [deviceId, deviceType, mobileNumber, imeiNumber, deviceModel, status, newAssignedUserId, id]
    );

    if (result.rows.length === 0)
      return res.status(404).json({ message: "Device not found" });

    await pool.query(
      `UPDATE device_tb_mapping
       SET device_id = $1,
           imei_number = $2,
           associated_user_id = $3,
           updated_at = NOW()
       WHERE device_id = $4`,
      [deviceId, imeiNumber, newAssignedUserId, oldDeviceId]
    );

    const dashboardSync = {};
    if (dbAssignedUserId && String(dbAssignedUserId) !== String(newAssignedUserId || "")) {
      dashboardSync.oldUser = await syncDashboardSafely(dbAssignedUserId);
    }
    if (newAssignedUserId) {
      dashboardSync.newUser = await syncDashboardSafely(newAssignedUserId);
    }
    dashboardSync.admin = await syncDashboardSafely(currentUser.client_id);

    res.json({ message: "Device updated successfully", device: result.rows[0], dashboardSync });
  } catch (err) {
    console.error(err);
    handleDuplicateError(err, res);
  }
};
// DELETE DEVICE
exports.deleteDevice = async (req, res) => {
  const { id } = req.params;
  const currentUser = req.currentUser || {};
  try {
    await ensureDeviceSchema();
    const lookup = await pool.query(
      `SELECT d.device_id, m.associated_user_id, m.thingsboard_device_id
       FROM devices d
       LEFT JOIN device_tb_mapping m ON m.device_id = d.device_id
       WHERE d.id = $1
         AND (
           $2 = 'admin'
           OR m.associated_user_id = $3
         )`,
      [id, currentUser.role, currentUser.client_id]
    );

    if (lookup.rows.length === 0)
      return res.status(404).json({ message: "Device not found" });

    // Block deletion if device is associated or has active trips
    const assocCheck = await pool.query("SELECT 1 FROM associations WHERE device_id = $1 LIMIT 1", [id]);
    const adminAssocCheck = await pool.query("SELECT 1 FROM admin_associations WHERE device_id = $1 LIMIT 1", [id]);
    const tripCheck = await pool.query(
      `SELECT 1 FROM trips t
       JOIN vehicles v ON v.registration_no = t.vehicle_id
       WHERE (
         v.id IN (SELECT vehicle_id FROM admin_associations WHERE device_id = $1)
         OR v.id IN (SELECT vehicle_id FROM associations WHERE device_id = $1)
       )
       AND t.status NOT IN ('Completed', 'Cancelled')
       LIMIT 1`,
      [id]
    );

    if (assocCheck.rows.length > 0 || adminAssocCheck.rows.length > 0 || tripCheck.rows.length > 0) {
      return res.status(400).json({
        message: "Already a association or trip has been associated to this device, please remove those and then you can edit or delete."
      });
    }

    const oldAssignedUserId = lookup.rows[0].associated_user_id;
    const thingsBoardDelete = await deleteThingsBoardDevice(
      lookup.rows[0].thingsboard_device_id,
      lookup.rows[0].device_id
    );

    const removedVehicleDriverAssociations = await pool.query(
      `DELETE FROM associations WHERE device_id = $1 RETURNING id`,
      [id]
    );

    const removedAssociations = await pool.query(
      `DELETE FROM admin_associations WHERE device_id = $1 RETURNING id`,
      [id]
    );

    await pool.query(`DELETE FROM device_tb_mapping WHERE device_id = $1`, [lookup.rows[0].device_id]);

    const result = await pool.query(
      `DELETE FROM devices WHERE id=$1
       RETURNING id, device_id, device_model`,
      [id]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ message: "Device not found" });

    if (oldAssignedUserId) {
      await syncDashboardSafely(oldAssignedUserId);
    }
    const dashboardSync = await syncDashboardSafely(currentUser.client_id);

    res.json({
      message: "Device deleted successfully",
      device: result.rows[0],
      thingsBoardDelete,
      removedAssociations: removedAssociations.rowCount,
      removedVehicleDriverAssociations: removedVehicleDriverAssociations.rowCount,
      dashboardSync,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};
