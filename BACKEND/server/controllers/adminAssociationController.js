const pool = require("../config/db");
const axios = require("axios");

let cachedTbToken = null;
let cachedTbTokenExpiry = null;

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
    return parsed?.id?.id || parsed?.id || null;
  } catch {
    return text;
  }
};

const renameThingsBoardDevice = async (thingsboardDeviceId, newName) => {
  const resolvedDeviceId = normalizeThingsBoardDeviceId(thingsboardDeviceId);
  if (!resolvedDeviceId || !newName) {
    return { skipped: true, reason: "Missing ThingsBoard device id or name" };
  }

  if (!process.env.TB_URL) {
    throw new Error("TB_URL is not configured");
  }

  try {
    const token = await getThingsBoardToken();
    const headers = { "X-Authorization": `Bearer ${token}` };
    const current = await axios.get(`${process.env.TB_URL}/api/device/${resolvedDeviceId}`, { headers });
    const updatedDevice = {
      ...current.data,
      name: newName,
    };

    await axios.post(`${process.env.TB_URL}/api/device`, updatedDevice, { headers });
    return { renamed: true, thingsboardDeviceId: resolvedDeviceId, name: newName };
  } catch (error) {
    console.error("ThingsBoard device rename failed:", error.response?.data || error.message);
    if (error.response?.status === 404) {
      return { skipped: true, reason: `Device ${resolvedDeviceId} not found on ThingsBoard` };
    }
    return {
      skipped: true,
      reason: `ThingsBoard rename failed: ${error.response?.data?.message || error.message}`
    };
  }
};

const getAssociationRenameInfo = async (vehicleId, deviceId) => {
  const result = await pool.query(
    `SELECT
       v.registration_no,
       d.device_id AS original_device_name,
       m.thingsboard_device_id
     FROM vehicles v
     JOIN devices d ON d.id = $2
     JOIN device_tb_mapping m ON m.device_id = d.device_id
     WHERE v.id = $1`,
    [vehicleId, deviceId]
  );

  return result.rows[0] || null;
};

const getExistingAssociationRenameInfo = async (associationId) => {
  const result = await pool.query(
    `SELECT
       aa.vehicle_id,
       aa.device_id,
       v.registration_no,
       d.device_id AS original_device_name,
       m.thingsboard_device_id
     FROM admin_associations aa
     JOIN vehicles v ON v.id = aa.vehicle_id
     JOIN devices d ON d.id = aa.device_id
     JOIN device_tb_mapping m ON m.device_id = d.device_id
     WHERE aa.id = $1`,
    [associationId]
  );

  return result.rows[0] || null;
};

// GET ALL
exports.getAllAdminAssociations = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  try {
    let result;
    if (role === "superadmin") {
      result = await pool.query(`
        SELECT 
          aa.id,
          aa.vehicle_id,
          aa.device_id,
          v.registration_no,
          v.vehicle_make,
          v.vehicle_model,
          d.device_id AS device_code,
          d.device_model,
          d.device_type,
          d.mobile_number,
          aa.created_at
        FROM admin_associations aa
        JOIN vehicles v ON v.id = aa.vehicle_id
        JOIN devices d ON d.id = aa.device_id
        ORDER BY aa.created_at DESC
      `);
    } else {
      result = await pool.query(`
        SELECT 
          aa.id,
          aa.vehicle_id,
          aa.device_id,
          v.registration_no,
          v.vehicle_make,
          v.vehicle_model,
          d.device_id AS device_code,
          d.device_model,
          d.device_type,
          d.mobile_number,
          aa.created_at
        FROM admin_associations aa
        JOIN vehicles v ON v.id = aa.vehicle_id
        JOIN devices d ON d.id = aa.device_id
        WHERE v.org_id = $1
        ORDER BY aa.created_at DESC
      `, [currentUser.org_id]);
    }
    res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET COUNT
exports.getAdminAssociationCount = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  try {
    let result;
    if (role === "superadmin") {
      result = await pool.query("SELECT COUNT(*) FROM admin_associations");
    } else {
      result = await pool.query(`
        SELECT COUNT(*) 
        FROM admin_associations aa
        JOIN vehicles v ON v.id = aa.vehicle_id
        WHERE v.org_id = $1
      `, [currentUser.org_id]);
    }
    res.json({ success: true, count: parseInt(result.rows[0].count) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET VEHICLES DROPDOWN
exports.getVehiclesDropdown = async (req, res) => {
  const currentAssociationId = req.query.currentAssociationId
    ? parseInt(req.query.currentAssociationId)
    : null;
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();

  try {
    let result;
    if (role === "superadmin") {
      result = await pool.query(`
        SELECT v.id, v.registration_no, v.vehicle_make, v.vehicle_model,
               v.client_id, u.full_name AS assigned_to_name
        FROM vehicles v
        LEFT JOIN userdetail u ON u.client_id = v.client_id
        WHERE v.client_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1
            FROM admin_associations aa
            WHERE aa.vehicle_id = v.id
              AND ($1::int IS NULL OR aa.id <> $1)
          )
        ORDER BY v.registration_no
      `, [currentAssociationId]);
    } else {
      result = await pool.query(`
        SELECT v.id, v.registration_no, v.vehicle_make, v.vehicle_model,
               v.client_id, u.full_name AS assigned_to_name
        FROM vehicles v
        LEFT JOIN userdetail u ON u.client_id = v.client_id
        WHERE v.org_id = $2
          AND v.client_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1
            FROM admin_associations aa
            WHERE aa.vehicle_id = v.id
              AND ($1::int IS NULL OR aa.id <> $1)
          )
        ORDER BY v.registration_no
      `, [currentAssociationId, currentUser.org_id]);
    }
    res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET AVAILABLE DEVICES (not linked to any vehicle in admin_associations)
exports.getAvailableDevices = async (req, res) => {
  const currentAssociationId = req.query.currentAssociationId
    ? parseInt(req.query.currentAssociationId)
    : null;
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();

  try {
    let result;
    if (role === "superadmin") {
      result = await pool.query(`
        SELECT d.id, d.device_id AS device_code, d.device_model, d.device_type, d.mobile_number,
               d.client_id AS associated_user_id, u.full_name AS assigned_to_name
        FROM devices d
        LEFT JOIN userdetail u ON u.client_id = d.client_id
        WHERE NOT EXISTS (
            SELECT 1
            FROM admin_associations aa
            WHERE aa.device_id = d.id
              AND ($1::int IS NULL OR aa.id <> $1)
          )
        ORDER BY d.device_id
      `, [currentAssociationId]);
    } else {
      result = await pool.query(`
        SELECT d.id, d.device_id AS device_code, d.device_model, d.device_type, d.mobile_number,
               d.client_id AS associated_user_id, u.full_name AS assigned_to_name
        FROM devices d
        LEFT JOIN userdetail u ON u.client_id = d.client_id
        WHERE d.org_id = $2
          AND NOT EXISTS (
            SELECT 1
            FROM admin_associations aa
            WHERE aa.device_id = d.id
              AND ($1::int IS NULL OR aa.id <> $1)
          )
        ORDER BY d.device_id
      `, [currentAssociationId, currentUser.org_id]);
    }
    res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// CREATE
exports.createAdminAssociation = async (req, res) => {
  const { vehicle_id, device_id } = req.body;

  if (!vehicle_id || !device_id)
    return res.status(400).json({ success: false, message: "vehicle_id and device_id are required" });

  try {
    const userAlignmentCheck = await pool.query(
      `SELECT v.client_id AS vehicle_user, m.associated_user_id AS device_user
       FROM vehicles v
       CROSS JOIN devices d
       JOIN device_tb_mapping m ON m.device_id = d.device_id
       WHERE v.id = $1 AND d.id = $2`,
      [vehicle_id, device_id]
    );

    if (userAlignmentCheck.rows.length > 0) {
      const { vehicle_user, device_user } = userAlignmentCheck.rows[0];
      if (vehicle_user && device_user && String(vehicle_user) !== String(device_user)) {
        return res.status(400).json({
          success: false,
          message: "Vehicle and device are assigned to different users. Please align their user assignments first."
        });
      }
    }

    // Check vehicle not already linked
    const vehicleCheck = await pool.query(
      "SELECT id FROM admin_associations WHERE vehicle_id = $1",
      [vehicle_id]
    );
    if (vehicleCheck.rows.length > 0)
      return res.status(400).json({ success: false, message: "This vehicle is already linked to a device" });

    // Check device not already linked
    const deviceCheck = await pool.query(
      "SELECT id FROM admin_associations WHERE device_id = $1",
      [device_id]
    );
    if (deviceCheck.rows.length > 0)
      return res.status(400).json({ success: false, message: "This device is already linked to a vehicle" });

    const result = await pool.query(`
      INSERT INTO admin_associations (vehicle_id, device_id)
      VALUES ($1, $2)
      RETURNING *
    `, [vehicle_id, device_id]);

    try {
      const renameInfo = await getAssociationRenameInfo(vehicle_id, device_id);
      const thingsBoardRename = renameInfo
        ? await renameThingsBoardDevice(renameInfo.thingsboard_device_id, renameInfo.registration_no) 
        : { skipped: true, reason: "Association device mapping not found" };

      res.status(201).json({ success: true, data: result.rows[0], thingsBoardRename });
    } catch (renameError) {
      await pool.query("DELETE FROM admin_associations WHERE id = $1", [result.rows[0].id]);
      throw renameError;
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// UPDATE
exports.updateAdminAssociation = async (req, res) => {
  const { id } = req.params;
  const { vehicle_id, device_id } = req.body;

  try {
    const oldRenameInfo = await getExistingAssociationRenameInfo(id);
    if (!oldRenameInfo) {
      return res.status(404).json({ success: false, message: "Admin association not found" });
    }

    const userAlignmentCheck = await pool.query(
      `SELECT v.client_id AS vehicle_user, m.associated_user_id AS device_user
       FROM vehicles v
       CROSS JOIN devices d
       JOIN device_tb_mapping m ON m.device_id = d.device_id
       WHERE v.id = $1 AND d.id = $2`,
      [vehicle_id, device_id]
    );

    if (userAlignmentCheck.rows.length > 0) {
      const { vehicle_user, device_user } = userAlignmentCheck.rows[0];
      if (vehicle_user && device_user && String(vehicle_user) !== String(device_user)) {
        return res.status(400).json({
          success: false,
          message: "Vehicle and device are assigned to different users. Please align their user assignments first."
        });
      }
    }

    const vehicleCheck = await pool.query(
      "SELECT id FROM admin_associations WHERE vehicle_id = $1 AND id != $2",
      [vehicle_id, id]
    );
    if (vehicleCheck.rows.length > 0)
      return res.status(400).json({ success: false, message: "This vehicle is already linked to another device" });

    const deviceCheck = await pool.query(
      "SELECT id FROM admin_associations WHERE device_id = $1 AND id != $2",
      [device_id, id]
    );
    if (deviceCheck.rows.length > 0)
      return res.status(400).json({ success: false, message: "This device is already linked to another vehicle" });

    const result = await pool.query(`
      UPDATE admin_associations
      SET vehicle_id = $1, device_id = $2, updated_at = NOW()
      WHERE id = $3
      RETURNING *
    `, [vehicle_id, device_id, id]);

    if (result.rows.length === 0)
      return res.status(404).json({ success: false, message: "Admin association not found" });

    const newRenameInfo = await getAssociationRenameInfo(vehicle_id, device_id);
    const thingsBoardRename = {};

    if (String(oldRenameInfo.device_id) !== String(device_id)) {
      thingsBoardRename.oldDevice = await renameThingsBoardDevice(
        oldRenameInfo.thingsboard_device_id,
        oldRenameInfo.original_device_name
      );
    }

    thingsBoardRename.newDevice = newRenameInfo
      ? await renameThingsBoardDevice(newRenameInfo.thingsboard_device_id, newRenameInfo.registration_no)
      : { skipped: true, reason: "Association device mapping not found" };

    res.json({ success: true, data: result.rows[0], thingsBoardRename });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE
exports.deleteAdminAssociation = async (req, res) => {
  const { id } = req.params;
  try {
    const renameInfo = await getExistingAssociationRenameInfo(id);
    if (!renameInfo) {
      return res.status(404).json({ success: false, message: "Admin association not found" });
    }

    // Check if there is an active trip for this admin association
    const tripCheck = await pool.query(
      `SELECT 1 FROM trips t
       JOIN vehicles v ON v.registration_no = t.vehicle_id
       JOIN admin_associations aa ON aa.vehicle_id = v.id
       WHERE aa.id = $1
         AND t.status NOT IN ('Completed', 'Cancelled')
       LIMIT 1`,
      [id]
    );

    if (tripCheck.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: "You can only remove this association after the associated trip is cancelled or deleted."
      });
    }

    const result = await pool.query(
      "DELETE FROM admin_associations WHERE id = $1 RETURNING *",
      [id]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ success: false, message: "Admin association not found" });

    const removedVehicleDriverAssociations = await pool.query(
      `DELETE FROM associations
       WHERE vehicle_id = $1
         AND device_id = $2
       RETURNING id`,
      [result.rows[0].vehicle_id, result.rows[0].device_id]
    );

    const thingsBoardRename = renameInfo
      ? await renameThingsBoardDevice(renameInfo.thingsboard_device_id, renameInfo.original_device_name)
      : { skipped: true, reason: "Association device mapping not found" };

    res.json({
      success: true,
      message: "Admin association removed successfully",
      removedVehicleDriverAssociations: removedVehicleDriverAssociations.rowCount,
      thingsBoardRename,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};
