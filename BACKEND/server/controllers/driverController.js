const pool = require("../config/db");
const {
  workbookToObjects,
  toBooleanStatus,
  toDateString,
  toOptionalInteger,
  cleanText,
  compactText,
  digitsOnly,
} = require("../services/excelImportService");

// --- Format Date to MM/DD/YYYY (Used for the 'password' field/DOB) ---
const formatDOB = (value) => {
  if (!value) return null;
  
  // If already MM/DD/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return value;
  
  // From YYYY-MM-DD (e.g. from DB or ISO string)
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [y, m, d] = value.substring(0, 10).split("-");
    return `${m}/${d}/${y}`;
  }
  
  // From JS Date object
  if (value instanceof Date) {
    const d = String(value.getDate()).padStart(2, "0");
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const y = value.getFullYear();
    return `${m}/${d}/${y}`;
  }
  
  return value;
};

// --- Validation helper ---
const validate = ({ driverName, licenseNo, licenseExpiry, phoneNumber, aadhaarNumber, password }) => {
  if (!driverName || !licenseNo || !licenseExpiry || !phoneNumber || !aadhaarNumber || !password)
    return "Missing required fields (Name, License, Expiry, Phone, Aadhaar, or DOB)";
  
  if (driverName.length > 50)
    return "Driver name is too long (max 50 characters)";
  
  if (licenseNo.length > 25)
    return "License number is too long (max 25 characters)";
  
  // FIX: Updated Regex to allow '+' and 10-15 digits for international phone numbers
  if (!/^\+?\d{10,15}$/.test(phoneNumber))
    return "Invalid phone number format (Use 10-15 digits with optional + country code)";
  
  if (!/^\d{12}$/.test(aadhaarNumber))
    return "Aadhaar number must be exactly 12 digits";

  // Check if password (DOB) is in MM/DD/YYYY format
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(password))
    return "Date of Birth must be in MM/DD/YYYY format";

  return null;
};

// --- Photo Helpers ---
const validatePhoto = (photo, fieldName) => {
  if (photo && !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(photo))
    return `Invalid format for ${fieldName}. Must be base64 jpeg/png/webp`;
  return null;
};

const stripPrefix = (photo) => {
  if (!photo) return null;
  while (/^data:image\/(jpeg|jpg|png|webp);base64,/.test(photo)) {
    photo = photo.replace(/^data:image\/(jpeg|jpg|png|webp);base64,/, '');
  }
  return photo;2
};

// --- Duplicate error helper ---
const handleDuplicateError = (err, res) => {
  if (err.code === "23505") {
    const detail = err.detail?.toLowerCase() || "";
    const field = detail.includes("license_no") ? "License number" : 
                  detail.includes("aadhaar_number") ? "Aadhaar number" : "Driver record";
    return res.status(400).json({ message: `${field} already exists` });
  }
  return res.status(500).json({ error: err.message });
};

// CREATE DRIVER
exports.createDriver = async (req, res) => {
  const { role, client_id: currentClientId, org_id } = req.currentUser;
  const client_id = (role === "admin" || role === "superadmin") ? (req.body.clientId ? parseInt(req.body.clientId) : null) : currentClientId;

  const {
    driverName, licenseNo, licenseExpiry, phoneNumber,
    aadhaarNumber, status, photoFront, photoLeft, photoRight,
    password // This is the DOB from the frontend
  } = req.body;

  const formattedDOB = formatDOB(password);

  const error = validate({ driverName, licenseNo, licenseExpiry, phoneNumber, aadhaarNumber, password: formattedDOB });
  if (error) return res.status(400).json({ message: error });

  const photoError = validatePhoto(photoFront, "photoFront") || validatePhoto(photoLeft, "photoLeft") || validatePhoto(photoRight, "photoRight");
  if (photoError) return res.status(400).json({ message: photoError });

  try {
    const result = await pool.query(
      `INSERT INTO drivers
        (driver_name, license_no, license_expiry, phone_number,
         aadhaar_number, status, photo_front, photo_left, photo_right, client_id, password, org_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [
        driverName, licenseNo, licenseExpiry, phoneNumber,
        aadhaarNumber, status !== undefined ? status : true,
        stripPrefix(photoFront), stripPrefix(photoLeft), stripPrefix(photoRight),
        client_id, formattedDOB, org_id
      ]
    );
    res.status(201).json({ message: "Driver created successfully", driver: result.rows[0] });
  } catch (err) {
    handleDuplicateError(err, res);
  }
};

// GET ALL DRIVERS
exports.getDrivers = async (req, res) => {
  const { client_id, role, org_id } = req.currentUser;
  const normalizedRole = String(role).toLowerCase();
  try {
    let query, params;
    if (normalizedRole === "superadmin") {
      query = `SELECT d.*, u.full_name AS assigned_to_name FROM drivers d LEFT JOIN userdetail u ON d.client_id = u.client_id ORDER BY d.updated_at DESC`;
      params = [];
    } else if (normalizedRole === "admin") {
      query = `SELECT d.*, u.full_name AS assigned_to_name FROM drivers d LEFT JOIN userdetail u ON d.client_id = u.client_id WHERE d.org_id = $1 ORDER BY d.updated_at DESC`;
      params = [org_id];
    } else {
      query = `SELECT d.*, u.full_name AS assigned_to_name FROM drivers d LEFT JOIN userdetail u ON d.client_id = u.client_id WHERE d.client_id = $1 OR d.client_id IS NULL ORDER BY d.updated_at DESC`;
      params = [client_id];
    }
    
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// UPDATE DRIVER
exports.updateDriver = async (req, res) => {
  const { id } = req.params;
  const { client_id: requesterClientId, role } = req.currentUser; // Renamed to avoid shadowing
  const {
    driverName, licenseNo, licenseExpiry, phoneNumber,
    aadhaarNumber, status, photoFront, photoLeft, photoRight,
    password 
  } = req.body;

  const formattedDOB = formatDOB(password);

  const error = validate({ driverName, licenseNo, licenseExpiry, phoneNumber, aadhaarNumber, password: formattedDOB });
  if (error) return res.status(400).json({ message: error });

  try {
    // 1. Fetch current driver assignment from DB
    const existingResult = await pool.query("SELECT client_id, driver_name FROM drivers WHERE id = $1", [id]);
    if (existingResult.rows.length === 0) return res.status(404).json({ message: "Driver not found" });

    const dbClientId = existingResult.rows[0].client_id;
    const newClientId = req.body.clientId ? parseInt(req.body.clientId) : null;
    const dbDriverName = existingResult.rows[0].driver_name;

    // Logic: If user is changing assignment, check for active links
    if (String(dbClientId) !== String(newClientId)) {
      const assocCheck = await pool.query("SELECT 1 FROM associations WHERE driver_id = $1 LIMIT 1", [id]);
      const tripCheck = await pool.query(
        `SELECT 1 FROM trips 
         WHERE (driver_id = $1 OR driver_name = $2) 
         AND status NOT IN ('Completed', 'Cancelled') LIMIT 1`,
        [id, dbDriverName]
      );

      if (assocCheck.rows.length > 0 || tripCheck.rows.length > 0) {
        return res.status(400).json({ 
          message: "Already a association or trip has been associated to this driver, please remove those and then you can edit or delete." 
        });
      }
    }

    const fields = [
      "driver_name=$1", "license_no=$2", "license_expiry=$3",
      "phone_number=$4", "aadhaar_number=$5", "status=$6",
      "password=$7", "updated_at=CURRENT_TIMESTAMP"
    ];
    const params = [driverName, licenseNo, licenseExpiry, phoneNumber, aadhaarNumber, status, formattedDOB];

    if (photoFront) { fields.push(`photo_front=$${params.length + 1}`); params.push(stripPrefix(photoFront)); }
    if (photoLeft)  { fields.push(`photo_left=$${params.length + 1}`);  params.push(stripPrefix(photoLeft));  }
    if (photoRight) { fields.push(`photo_right=$${params.length + 1}`); params.push(stripPrefix(photoRight)); }

    if (role === "admin") {
      fields.push(`client_id=$${params.length + 1}`);
      params.push(newClientId);
    }

    let ownerCheck = "";
    if (role !== "admin") {
      params.push(requesterClientId);
      ownerCheck = ` AND client_id=$${params.length}`;
    }
    params.push(id);

    const result = await pool.query(
      `UPDATE drivers SET ${fields.join(", ")} WHERE id=$${params.length}${ownerCheck} RETURNING *`,
      params
    );

    if (result.rows.length === 0) return res.status(404).json({ message: "Driver not found" });
    res.json({ message: "Driver updated successfully", driver: result.rows[0] });
  } catch (err) {
    handleDuplicateError(err, res);
  }
};  

// DELETE DRIVER
exports.deleteDriver = async (req, res) => {
  const { id } = req.params;
  const { client_id, role } = req.currentUser;
  try {
    const driverLookup = await pool.query("SELECT driver_name FROM drivers WHERE id = $1", [id]);
    if (driverLookup.rows.length === 0) return res.status(404).json({ message: "Driver not found" });
    const dbDriverName = driverLookup.rows[0].driver_name;

    const assocCheck = await pool.query("SELECT 1 FROM associations WHERE driver_id = $1 LIMIT 1", [id]);
    const tripCheck = await pool.query(
      `SELECT 1 FROM trips 
       WHERE (driver_id = $1 OR driver_name = $2) 
       AND status NOT IN ('Completed', 'Cancelled') LIMIT 1`,
      [id, dbDriverName]
    );

    if (assocCheck.rows.length > 0 || tripCheck.rows.length > 0) {
      return res.status(400).json({ 
        message: "Already a association or trip has been associated to this driver, please remove those and then you can edit or delete." 
      });
    }

    const query = role === "admin" ? `DELETE FROM drivers WHERE id=$1 RETURNING id` : `DELETE FROM drivers WHERE id=$1 AND client_id=$2 RETURNING id`;
    const params = role === "admin" ? [id] : [id, client_id];
    const result = await pool.query(query, params);
    if (result.rows.length === 0) return res.status(404).json({ message: "Not found or unauthorized" });
    res.json({ message: "Driver deleted successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// IMPORT DRIVERS
exports.importDrivers = async (req, res) => {
  const { role, client_id: currentClientId } = req.currentUser;
  if (!req.file?.buffer) return res.status(400).json({ message: "Excel file is required" });

  try {
    const aliases = {
      driverName: ["Driver Name"],
      licenseNo: ["License No"],
      licenseExpiry: ["License Expiry"],
      phoneNumber: ["Phone Number"],
      aadhaarNumber: ["AADHAAR Number", "Aadhaar Number"],
      status: ["Status"],
      dob: ["Date of Birth", "DOB", "Dob", "Password"],
      clientId: ["Assigned To", "Assign To", "Client ID"],
    };
    const rows = workbookToObjects(req.file.buffer, ["drivers", "driver", "sheet1"], 1, aliases);
    const imported = [];
    const errors = [];

    for (const row of rows) {
      const clientId = role === "admin" ? toOptionalInteger(row.clientId) : currentClientId;
      const payload = {
        driverName: cleanText(row.driverName),
        licenseNo: compactText(row.licenseNo),
        licenseExpiry: toDateString(row.licenseExpiry),
        phoneNumber: digitsOnly(row.phoneNumber), // Note: Imports usually strip dial codes for DB consistency
        aadhaarNumber: digitsOnly(row.aadhaarNumber),
        status: toBooleanStatus(row.status, true),
        password: formatDOB(toDateString(row.dob)),
      };

      try {
        const error = validate(payload);
        if (error) throw new Error(error);

        const result = await pool.query(
          `INSERT INTO drivers (driver_name, license_no, license_expiry, phone_number, aadhaar_number, status, client_id, password, org_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [payload.driverName, payload.licenseNo, payload.licenseExpiry, payload.phoneNumber, payload.aadhaarNumber, payload.status, clientId, payload.password, req.currentUser.org_id]
        );
        imported.push({ rowNumber: row.rowNumber, driver: result.rows[0] });
      } catch (error) {
        errors.push({ rowNumber: row.rowNumber, message: error.message });
      }
    }
    res.json({ message: "Import completed", importedCount: imported.length, errorCount: errors.length, errors });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getDriverCount = async (req, res) => {
  const { client_id, role, org_id } = req.currentUser;
  const normalizedRole = String(role).toLowerCase();
  try {
    let result;
    if (normalizedRole === "superadmin") {
      result = await pool.query("SELECT COUNT(*) FROM drivers");
    } else if (normalizedRole === "admin") {
      result = await pool.query("SELECT COUNT(*) FROM drivers WHERE org_id = $1", [org_id]);
    } else {
      result = await pool.query("SELECT COUNT(*) FROM drivers WHERE client_id = $1 OR client_id IS NULL", [client_id]);
    }
    res.json({ totalDrivers: parseInt(result.rows[0].count) });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch count" });
  }
};

exports.getDriverById = async (req, res) => {
  const { id } = req.params;
  const { client_id, role, org_id } = req.currentUser;
  const normalizedRole = String(role).toLowerCase();
  try {
    let query, params;
    if (normalizedRole === "superadmin") {
      query = `SELECT d.*, u.full_name AS assigned_to_name FROM drivers d LEFT JOIN userdetail u ON d.client_id = u.client_id WHERE d.id = $1`;
      params = [id];
    } else if (normalizedRole === "admin") {
      query = `SELECT d.*, u.full_name AS assigned_to_name FROM drivers d LEFT JOIN userdetail u ON d.client_id = u.client_id WHERE d.id = $1 AND d.org_id = $2`;
      params = [id, org_id];
    } else {
      query = `SELECT d.*, u.full_name AS assigned_to_name FROM drivers d LEFT JOIN userdetail u ON d.client_id = u.client_id WHERE d.id = $1 AND (d.client_id = $2 OR d.client_id IS NULL)`;
      params = [id, client_id];
    }
    const result = await pool.query(query, params);
    if (result.rows.length === 0) return res.status(404).json({ message: "Driver not found" });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};