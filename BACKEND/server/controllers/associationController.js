const pool = require("../config/db");


exports.getVehiclesWithDevice = async (req, res) => {
  const { client_id, role } = req.currentUser;
  const currentAssociationId = req.query.currentAssociationId
    ? parseInt(req.query.currentAssociationId)
    : null;

  try {
    const normalizedRole = String(role).toLowerCase();
    let result;
    if (normalizedRole === "superadmin") {
      result = await pool.query(
        `SELECT v.id AS vehicle_id, v.registration_no,
                v.client_id, u.full_name AS assigned_to_name,
                d.id AS device_id, d.device_id AS device_code
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         LEFT JOIN userdetail u ON u.client_id = v.client_id
         WHERE v.client_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1
             FROM associations a
             WHERE a.vehicle_id = aa.vehicle_id
               AND ($1::int IS NULL OR a.id <> $1)
           )
         ORDER BY v.registration_no`,
        [currentAssociationId]
      );
    } else if (normalizedRole === "admin") {
      result = await pool.query(
        `SELECT v.id AS vehicle_id, v.registration_no,
                v.client_id, u.full_name AS assigned_to_name,
                d.id AS device_id, d.device_id AS device_code
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         LEFT JOIN userdetail u ON u.client_id = v.client_id
         WHERE v.org_id = $1
           AND v.client_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1
             FROM associations a
             WHERE a.vehicle_id = aa.vehicle_id
               AND ($2::int IS NULL OR a.id <> $2)
           )
         ORDER BY v.registration_no`,
        [req.currentUser.org_id, currentAssociationId]
      );
    } else {
      result = await pool.query(
        `SELECT v.id AS vehicle_id, v.registration_no,
                v.client_id, u.full_name AS assigned_to_name,
                d.id AS device_id, d.device_id AS device_code
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         LEFT JOIN userdetail u ON u.client_id = v.client_id
         WHERE v.client_id = $1
           AND (d.client_id = $1 OR d.client_id IS NULL)
           AND NOT EXISTS (
             SELECT 1
             FROM associations a
             WHERE a.vehicle_id = aa.vehicle_id
               AND a.client_id = $1
               AND ($2::int IS NULL OR a.id <> $2)
           )
         ORDER BY v.registration_no`,
        [client_id, currentAssociationId]
      );
    }

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};


exports.getAvailableDrivers = async (req, res) => {
  const { client_id, role } = req.currentUser;
  const currentAssociationId = req.query.currentAssociationId
    ? parseInt(req.query.currentAssociationId)
    : null;

  try {
    const normalizedRole = String(role).toLowerCase();
    let result;
    if (normalizedRole === "superadmin") {
      result = await pool.query(
        `SELECT d.id AS driver_id, d.driver_name, d.license_no,
                d.client_id, u.full_name AS assigned_to_name
         FROM drivers d
         LEFT JOIN userdetail u ON u.client_id = d.client_id
         WHERE NOT EXISTS (
           SELECT 1
           FROM associations a
           WHERE a.driver_id = d.id
             AND ($1::int IS NULL OR a.id <> $1)
         )
         ORDER BY driver_name`,
        [currentAssociationId]
      );
    } else if (normalizedRole === "admin") {
      result = await pool.query(
        `SELECT d.id AS driver_id, d.driver_name, d.license_no,
                d.client_id, u.full_name AS assigned_to_name
         FROM drivers d
         LEFT JOIN userdetail u ON u.client_id = d.client_id
         WHERE d.org_id = $1
           AND NOT EXISTS (
             SELECT 1
             FROM associations a
             WHERE a.driver_id = d.id
               AND ($2::int IS NULL OR a.id <> $2)
           )
         ORDER BY driver_name`,
        [req.currentUser.org_id, currentAssociationId]
      );
    } else {
      result = await pool.query(
        `SELECT d.id AS driver_id, d.driver_name, d.license_no,
                d.client_id, u.full_name AS assigned_to_name
         FROM drivers d
         LEFT JOIN userdetail u ON u.client_id = d.client_id
         WHERE d.client_id = $1
           AND NOT EXISTS (
             SELECT 1
             FROM associations a
             WHERE a.driver_id = d.id
               AND a.client_id = $1
               AND ($2::int IS NULL OR a.id <> $2)
           )
         ORDER BY driver_name`,
        [client_id, currentAssociationId]
      );
    }

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};


exports.createAssociation = async (req, res) => {
  const { client_id, role } = req.currentUser;
  const { vehicleId, deviceId, driverId, country, status } = req.body;

  if (!vehicleId || !deviceId || !driverId) {
    return res.status(400).json({ message: "vehicleId, deviceId and driverId are required" });
  }

  try {
    const normalizedRole = String(role).toLowerCase();
    let vehicleCheck;
    if (normalizedRole === "superadmin") {
      vehicleCheck = await pool.query(
        `SELECT aa.id, v.client_id AS target_client_id, d.client_id AS device_user_id
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         WHERE aa.vehicle_id = $1
           AND aa.device_id = $2
           AND v.client_id IS NOT NULL
           AND v.client_id = d.client_id`,
        [vehicleId, deviceId]
      );
    } else if (normalizedRole === "admin") {
      vehicleCheck = await pool.query(
        `SELECT aa.id, v.client_id AS target_client_id, d.client_id AS device_user_id
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         WHERE aa.vehicle_id = $1
           AND aa.device_id = $2
           AND v.org_id = $3
           AND v.client_id IS NOT NULL
           AND v.client_id = d.client_id`,
        [vehicleId, deviceId, req.currentUser.org_id]
      );
    } else {
      vehicleCheck = await pool.query(
        `SELECT aa.id
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         WHERE aa.vehicle_id = $1
           AND aa.device_id = $2
           AND v.client_id = $3
           AND d.client_id = $3`,
        [vehicleId, deviceId, client_id]
      );
    }

    if (vehicleCheck.rows.length === 0) {
      return res.status(400).json({ message: "Selected vehicle and device are not available to this user" });
    }

    const targetClientId = (normalizedRole === "superadmin" || normalizedRole === "admin")
      ? vehicleCheck.rows[0].target_client_id
      : client_id;

    const duplicateCheck = await pool.query(
      `SELECT id
       FROM associations
       WHERE (vehicle_id = $1 OR device_id = $2 OR driver_id = $3)
         AND ($4 = 'superadmin' OR $4 = 'admin' OR client_id = $5)`,
      [vehicleId, deviceId, driverId, normalizedRole, targetClientId]
    );
    if (duplicateCheck.rows.length > 0) {
      return res.status(400).json({ message: "Selected vehicle, device or driver is already associated" });
    }

    let driverCheck;
    if (normalizedRole === "superadmin") {
      driverCheck = await pool.query(
        `SELECT id FROM drivers WHERE id = $1`,
        [driverId]
      );
    } else if (normalizedRole === "admin") {
      driverCheck = await pool.query(
        `SELECT id FROM drivers WHERE id = $1 AND org_id = $2`,
        [driverId, req.currentUser.org_id]
      );
    } else {
      driverCheck = await pool.query(
        `SELECT id FROM drivers WHERE id = $1 AND client_id = $2`,
        [driverId, targetClientId]
      );
    }
    if (driverCheck.rows.length === 0) {
      return res.status(400).json({ message: "Selected driver is not available to this user" });
    }

    const result = await pool.query(
      `INSERT INTO associations (vehicle_id, device_id, driver_id, country, status, client_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [vehicleId, deviceId, driverId, country || "India",
       status !== undefined ? status : true, targetClientId]
    );

    res.status(201).json({
      message: "Association created successfully",
      association: result.rows[0],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};


exports.getAssociations = async (req, res) => {
  const { client_id, role } = req.currentUser;
  try {
    const normalizedRole = String(role).toLowerCase();
    const result = normalizedRole === "superadmin"
      ? await pool.query(
          `SELECT a.id, a.vehicle_id, a.device_id, a.driver_id,
                  v.registration_no, d.device_id AS device_code,
                  dr.driver_name, dr.license_no,
                  a.country, a.status, a.created_at
           FROM associations a
           JOIN vehicles v ON v.id = a.vehicle_id
           JOIN devices d ON d.id = a.device_id
           JOIN drivers dr ON dr.id = a.driver_id
           ORDER BY a.created_at DESC`
        )
      : normalizedRole === "admin"
      ? await pool.query(
          `SELECT a.id, a.vehicle_id, a.device_id, a.driver_id,
                  v.registration_no, d.device_id AS device_code,
                  dr.driver_name, dr.license_no,
                  a.country, a.status, a.created_at,
                  false AS needs_driver,
                  NULL::integer AS admin_association_id
           FROM associations a
           JOIN vehicles v ON v.id = a.vehicle_id
           JOIN devices d ON d.id = a.device_id
           JOIN drivers dr ON dr.id = a.driver_id
           WHERE v.org_id = $1

           UNION ALL

           SELECT aa.id, aa.vehicle_id, aa.device_id, NULL AS driver_id,
                  v.registration_no, d.device_id AS device_code,
                  NULL AS driver_name, NULL AS license_no,
                  NULL AS country, NULL AS status, aa.created_at,
                  true AS needs_driver,
                  aa.id AS admin_association_id
           FROM admin_associations aa
           JOIN vehicles v ON v.id = aa.vehicle_id
           JOIN devices d ON d.id = aa.device_id
           WHERE v.org_id = $1
             AND NOT EXISTS (
               SELECT 1
               FROM associations a
               WHERE a.vehicle_id = aa.vehicle_id
                 AND a.device_id = aa.device_id
                 AND a.client_id = v.client_id
             )
           ORDER BY created_at DESC`,
          [req.currentUser.org_id]
        )
      : await pool.query(
          `SELECT a.id, a.vehicle_id, a.device_id, a.driver_id,
                  v.registration_no, d.device_id AS device_code,
                  dr.driver_name, dr.license_no,
                  a.country, a.status, a.created_at,
                  false AS needs_driver,
                  NULL::integer AS admin_association_id
           FROM associations a
           JOIN vehicles v ON v.id = a.vehicle_id
           JOIN devices d ON d.id = a.device_id
           JOIN drivers dr ON dr.id = a.driver_id
           WHERE a.client_id = $1

           UNION ALL

           SELECT aa.id, aa.vehicle_id, aa.device_id, NULL AS driver_id,
                  v.registration_no, d.device_id AS device_code,
                  NULL AS driver_name, NULL AS license_no,
                  NULL AS country, NULL AS status, aa.created_at,
                  true AS needs_driver,
                  aa.id AS admin_association_id
           FROM admin_associations aa
           JOIN vehicles v ON v.id = aa.vehicle_id
           JOIN devices d ON d.id = aa.device_id
           WHERE v.client_id = $1
             AND (d.client_id = $1 OR d.client_id IS NULL)
             AND NOT EXISTS (
               SELECT 1
               FROM associations a
               WHERE a.vehicle_id = aa.vehicle_id
                 AND a.device_id = aa.device_id
                 AND a.client_id = $1
             )
           ORDER BY created_at DESC`,
          [client_id]
        );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};


exports.getAssociationById = async (req, res) => {
  const { id } = req.params;
  const { client_id, role } = req.currentUser;
  try {
    const normalizedRole = String(role).toLowerCase();
    const result = normalizedRole === "superadmin"
      ? await pool.query(
          `SELECT a.id, a.vehicle_id, v.registration_no,
                  a.device_id, d.device_id AS device_code,
                  a.driver_id, dr.driver_name, dr.license_no,
                  a.country, a.status, a.created_at
           FROM associations a
           JOIN vehicles v ON v.id = a.vehicle_id
           JOIN devices d ON d.id = a.device_id
           JOIN drivers dr ON dr.id = a.driver_id
           WHERE a.id = $1`, [id]
        )
      : normalizedRole === "admin"
      ? await pool.query(
          `SELECT a.id, a.vehicle_id, v.registration_no,
                  a.device_id, d.device_id AS device_code,
                  a.driver_id, dr.driver_name, dr.license_no,
                  a.country, a.status, a.created_at
           FROM associations a
           JOIN vehicles v ON v.id = a.vehicle_id
           JOIN devices d ON d.id = a.device_id
           JOIN drivers dr ON dr.id = a.driver_id
           WHERE a.id = $1 AND v.org_id = $2`,
          [id, req.currentUser.org_id]
        )
      : await pool.query(
          `SELECT a.id, a.vehicle_id, v.registration_no,
                  a.device_id, d.device_id AS device_code,
                  a.driver_id, dr.driver_name, dr.license_no,
                  a.country, a.status, a.created_at
           FROM associations a
           JOIN vehicles v ON v.id = a.vehicle_id
           JOIN devices d ON d.id = a.device_id
           JOIN drivers dr ON dr.id = a.driver_id
           WHERE a.id = $1 AND a.client_id = $2`,
          [id, client_id]
        );

    if (result.rows.length === 0)
      return res.status(404).json({ message: "Association not found" });

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};


exports.updateAssociation = async (req, res) => {
  const { id } = req.params;
  const { client_id, role } = req.currentUser;
  const { vehicleId, deviceId, driverId, country, status } = req.body;

  if (!vehicleId || !deviceId || !driverId) {
    return res.status(400).json({ message: "vehicleId, deviceId and driverId are required" });
  }

  try {
    const normalizedRole = String(role).toLowerCase();
    let vehicleCheck;
    if (normalizedRole === "superadmin") {
      vehicleCheck = await pool.query(
        `SELECT aa.id, v.client_id AS target_client_id, d.client_id AS device_user_id
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         WHERE aa.vehicle_id = $1
           AND aa.device_id = $2
           AND v.client_id IS NOT NULL
           AND v.client_id = d.client_id`,
        [vehicleId, deviceId]
      );
    } else if (normalizedRole === "admin") {
      vehicleCheck = await pool.query(
        `SELECT aa.id, v.client_id AS target_client_id, d.client_id AS device_user_id
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         WHERE aa.vehicle_id = $1
           AND aa.device_id = $2
           AND v.org_id = $3
           AND v.client_id IS NOT NULL
           AND v.client_id = d.client_id`,
        [vehicleId, deviceId, req.currentUser.org_id]
      );
    } else {
      vehicleCheck = await pool.query(
        `SELECT aa.id
         FROM admin_associations aa
         JOIN vehicles v ON v.id = aa.vehicle_id
         JOIN devices d ON d.id = aa.device_id
         WHERE aa.vehicle_id = $1
           AND aa.device_id = $2
           AND v.client_id = $3
           AND d.client_id = $3`,
        [vehicleId, deviceId, client_id]
      );
    }

    if (vehicleCheck.rows.length === 0) {
      return res.status(400).json({ message: "Selected vehicle and device are not available to this user" });
    }

    const targetClientId = (normalizedRole === "superadmin" || normalizedRole === "admin")
      ? vehicleCheck.rows[0].target_client_id
      : client_id;

    const duplicateCheck = await pool.query(
      `SELECT id
       FROM associations
       WHERE (vehicle_id = $1 OR device_id = $2 OR driver_id = $3)
         AND id != $4
         AND ($5 = 'superadmin' OR $5 = 'admin' OR client_id = $6)`,
      [vehicleId, deviceId, driverId, id, normalizedRole, targetClientId]
    );
    if (duplicateCheck.rows.length > 0) {
      return res.status(400).json({ message: "Selected vehicle, device or driver is already associated" });
    }

    let driverCheck;
    if (normalizedRole === "superadmin") {
      driverCheck = await pool.query(
        `SELECT id FROM drivers WHERE id = $1`,
        [driverId]
      );
    } else if (normalizedRole === "admin") {
      driverCheck = await pool.query(
        `SELECT id FROM drivers WHERE id = $1 AND org_id = $2`,
        [driverId, req.currentUser.org_id]
      );
    } else {
      driverCheck = await pool.query(
        `SELECT id FROM drivers WHERE id = $1 AND client_id = $2`,
        [driverId, targetClientId]
      );
    }
    if (driverCheck.rows.length === 0) {
      return res.status(400).json({ message: "Selected driver is not available to this user" });
    }

    const result = (normalizedRole === "superadmin" || normalizedRole === "admin")
      ? await pool.query(
          `UPDATE associations
           SET vehicle_id=$1, device_id=$2, driver_id=$3, country=$4, status=$5, client_id=$6
           WHERE id=$7 RETURNING *`,
          [vehicleId, deviceId, driverId, country || "India", status, targetClientId, id]
        )
      : await pool.query(
          `UPDATE associations
           SET vehicle_id=$1, device_id=$2, driver_id=$3, country=$4, status=$5
           WHERE id=$6 AND client_id=$7 RETURNING *`,
          [vehicleId, deviceId, driverId, country || "India", status, id, client_id]
        );

    if (result.rows.length === 0)
      return res.status(404).json({ message: "Association not found or unauthorized" });

    res.json({ message: "Association updated successfully", association: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};


exports.deleteAssociation = async (req, res) => {
  const { id } = req.params;
  const { client_id, role } = req.currentUser;
  try {
    const normalizedRole = String(role).toLowerCase();

    // Check if there is an active trip for this association
    const tripCheck = await pool.query(
      `SELECT 1 FROM trips t
       JOIN vehicles v ON v.registration_no = t.vehicle_id
       JOIN associations a ON a.vehicle_id = v.id AND a.driver_id = t.driver_id
       WHERE a.id = $1
         AND t.status NOT IN ('Completed', 'Cancelled')
       LIMIT 1`,
      [id]
    );

    if (tripCheck.rows.length > 0) {
      return res.status(400).json({
        message: "You can only remove this association after the associated trip is cancelled or deleted."
      });
    }

    const result = (normalizedRole === "superadmin" || normalizedRole === "admin")
      ? await pool.query(
          `DELETE FROM associations 
           WHERE id=$1 
             AND ($2 = 'superadmin' OR vehicle_id IN (SELECT id FROM vehicles WHERE org_id = $3))
           RETURNING id`,
          [id, normalizedRole, req.currentUser.org_id]
        )
      : await pool.query(
          `DELETE FROM associations WHERE id=$1 AND client_id=$2 RETURNING id`,
          [id, client_id]
        );

    if (result.rows.length === 0)
      return res.status(404).json({ message: "Association not found or unauthorized" });

    res.json({ message: "Association deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};
