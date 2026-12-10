const pool = require("../config/db");
const {
  workbookToObjects,
  toDateString,
  toOptionalInteger,
  cleanText,
} = require("../services/excelImportService");

// --- Validation helper ---
const validate = ({
  registrationNo, dateOfRegistration, registrationValidity,
  chassisNumber, engineNumber, ownerName, vehicleMake,
  vehicleModel, manufacturingDate, fuelType, insuranceNumber, insuranceDate
}) => {
  if (!registrationNo || !dateOfRegistration || !registrationValidity ||
      !chassisNumber || !engineNumber || !ownerName || !vehicleMake ||
      !vehicleModel || !manufacturingDate || !fuelType ||
      !insuranceNumber || !insuranceDate)
    return "Missing required fields";

  if (registrationNo.length > 10)  return "Registration No. must be max 10 characters";
  if (chassisNumber.length > 20)   return "Chassis Number must be max 20 characters";
  if (engineNumber.length > 20)    return "Engine Number must be max 20 characters";
  if (ownerName.length > 20)       return "Owner Name must be max 20 characters";
  if (vehicleMake.length > 16)     return "Vehicle Make must be max 16 characters";
  if (vehicleModel.length > 16)    return "Vehicle Model must be max 16 characters";
  if (insuranceNumber.length > 20) return "Insurance Number must be max 20 characters";

  const validFuelTypes = ["Petrol", "Diesel", "CNG", "Electric"];
  if (!validFuelTypes.includes(fuelType))
    return `Fuel type must be one of: ${validFuelTypes.join(", ")}`;

  return null;
};

// --- Duplicate error helper ---
const handleDuplicateError = (err, res) => {
  if (err.code === "23505") {
    if (err.detail?.includes("registration_no"))  return res.status(400).json({ message: "Registration number already exists" });
    if (err.detail?.includes("chassis_number"))   return res.status(400).json({ message: "Chassis number already exists" });
    if (err.detail?.includes("engine_number"))    return res.status(400).json({ message: "Engine number already exists" });
    if (err.detail?.includes("insurance_number")) return res.status(400).json({ message: "Insurance number already exists" });
  }
  return res.status(500).json({ error: err.message });
};

const stripPrefix = (photo) => {
  if (!photo) return null;
  return photo.replace(/^data:image\/(jpeg|jpg|png|webp);base64,/, '');
};

const notifyVehiclesChanged = (req) => {
  req.app.get("io")?.emit("vehicles:changed");
};

// CREATE VEHICLE
exports.createVehicle = async (req, res) => {
  const { client_id: currentClientId, org_id } = req.currentUser;
  const role = String(req.currentUser.role).toLowerCase();

  // Admin can assign to a specific client via clientId in body
  // If admin leaves it blank (null), vehicle is visible to all users
  // Non-admin always uses their own client_id
  const client_id = (role === "admin" || role === "superadmin")
    ? (req.body.clientId ? parseInt(req.body.clientId) : null)
    : currentClientId;

  const {
    registrationNo, dateOfRegistration, registrationValidity,
    chassisNumber, engineNumber, ownerName, vehicleMake,
    vehicleModel, manufacturingDate, fuelType,
    insuranceNumber, insuranceDate, lastPucDate, pucDueOn, photo
  } = req.body;

  const error = validate({
    registrationNo, dateOfRegistration, registrationValidity,
    chassisNumber, engineNumber, ownerName, vehicleMake,
    vehicleModel, manufacturingDate, fuelType, insuranceNumber, insuranceDate
  });
  if (error) return res.status(400).json({ message: error });


  try {
    const result = await pool.query(
      `INSERT INTO vehicles
        (registration_no, date_of_registration, registration_validity,
         chassis_number, engine_number, owner_name, vehicle_make,
         vehicle_model, manufacturing_date, fuel_type,
         insurance_number, insurance_date, last_puc_date, puc_due_on, photo, client_id, org_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       RETURNING *`,
      [
        registrationNo, dateOfRegistration, registrationValidity,
        chassisNumber, engineNumber, ownerName, vehicleMake,
        vehicleModel, manufacturingDate, fuelType,
        insuranceNumber, insuranceDate,
        lastPucDate || null, pucDueOn || null, stripPrefix(photo),
        client_id,
        org_id
      ]
    );

    notifyVehiclesChanged(req);
    res.status(201).json({
      message: "Vehicle created successfully",
      vehicle: result.rows[0],
    });
  } catch (err) {
    console.error(err);
    handleDuplicateError(err, res);
  }
};

// GET ALL VEHICLES
exports.getVehicles = async (req, res) => {
  const { client_id, role, org_id } = req.currentUser;
  const normalizedRole = String(role).toLowerCase();
  try {
    let result;
    const baseQuery = `
      SELECT 
        v.*,
        u.full_name AS assigned_to_name,
        vt.lat,
        vt.lng,
        vt.speed,
        vt.trip_status,
        vt.engine_rpm,
        vt.overspeed,
        vt.driver_name   AS current_driver,
        vt.created_at    AS last_seen
      FROM vehicles v
      LEFT JOIN userdetail u ON v.client_id = u.client_id
      LEFT JOIN LATERAL (
        SELECT lat, lng, speed, trip_status, engine_rpm, overspeed, driver_name, created_at
        FROM vehicle_tracking
        WHERE vehicle_id = v.registration_no
        ORDER BY created_at DESC
        LIMIT 1
      ) vt ON true
    `;

    if (normalizedRole === "superadmin") {
      result = await pool.query(`${baseQuery} ORDER BY v.id DESC`);
    } else if (normalizedRole === "admin") {
      result = await pool.query(`${baseQuery} WHERE v.org_id = $1 ORDER BY v.id DESC`, [org_id]);
    } else {
      result = await pool.query(
        `${baseQuery}
         WHERE v.client_id = $1
            OR (v.client_id IS NULL AND v.org_id = $2)
            OR v.client_id IN (
              SELECT admin_user.client_id
              FROM userdetail admin_user
              WHERE admin_user.org_id = $2
                AND LOWER(admin_user.role) = 'admin'
            )
         ORDER BY v.id DESC`,
        [client_id, org_id]
      );
    }

    res.json(result.rows);
  } catch (err) {
    console.error("getVehicles error:", err.message);
    res.status(500).json({ error: err.message });
  }
};

// GET VEHICLE COUNT
exports.getVehicleCount = async (req, res) => {
  const { client_id, role, org_id } = req.currentUser;
  const normalizedRole = String(role).toLowerCase();
  try {
    let result;
    if (normalizedRole === "superadmin") {
      result = await pool.query("SELECT COUNT(*) FROM vehicles");
    } else if (normalizedRole === "admin") {
      result = await pool.query("SELECT COUNT(*) FROM vehicles WHERE org_id = $1", [org_id]);
    } else {
      result = await pool.query(
        `SELECT COUNT(*)
         FROM vehicles v
         WHERE v.client_id = $1
            OR (v.client_id IS NULL AND v.org_id = $2)
            OR v.client_id IN (
              SELECT admin_user.client_id
              FROM userdetail admin_user
              WHERE admin_user.org_id = $2
                AND LOWER(admin_user.role) = 'admin'
            )`,
        [client_id, org_id]
      );
    }

    res.json({ totalVehicles: parseInt(result.rows[0].count) });
  } catch (err) {
    console.error("getVehicleCount error:", err.message);
    res.status(500).json({ error: "Failed to fetch vehicle count" });
  }
};

// GET VEHICLE BY ID
exports.getVehicleById = async (req, res) => {
  const { id } = req.params;
  const { client_id, role, org_id } = req.currentUser;
  const normalizedRole = String(role).toLowerCase();
  try {
    let result;
    if (normalizedRole === "superadmin") {
      result = await pool.query(
        `SELECT v.*, u.full_name AS assigned_to_name
         FROM vehicles v
         LEFT JOIN userdetail u ON v.client_id = u.client_id
         WHERE v.id = $1`,
        [id]
      );
    } else if (normalizedRole === "admin") {
      result = await pool.query(
        `SELECT v.*, u.full_name AS assigned_to_name
         FROM vehicles v
         LEFT JOIN userdetail u ON v.client_id = u.client_id
         WHERE v.id = $1 AND v.org_id = $2`,
        [id, org_id]
      );
    } else {
      result = await pool.query(
        `SELECT v.*, u.full_name AS assigned_to_name
         FROM vehicles v
         LEFT JOIN userdetail u ON v.client_id = u.client_id
         WHERE v.id = $1
           AND (
             v.client_id = $2
             OR (v.client_id IS NULL AND v.org_id = $3)
             OR v.client_id IN (
               SELECT admin_user.client_id
               FROM userdetail admin_user
               WHERE admin_user.org_id = $3
                 AND LOWER(admin_user.role) = 'admin'
             )
           )`,
        [id, client_id, org_id]
      );
    }

    if (result.rows.length === 0)
      return res.status(404).json({ message: "Vehicle not found" });

    res.json(result.rows[0]);
  } catch (err) {
    console.error("getVehicleById error:", err.message);
    res.status(500).json({ error: err.message });
  }
};

// UPDATE VEHICLE
exports.updateVehicle = async (req, res) => {
  const { id } = req.params;
  const { client_id: requesterClientId } = req.currentUser;
  const role = String(req.currentUser.role).toLowerCase();
  const {
    registrationNo, dateOfRegistration, registrationValidity,
    chassisNumber, engineNumber, ownerName, vehicleMake,
    vehicleModel, manufacturingDate, fuelType,
    insuranceNumber, insuranceDate, lastPucDate, pucDueOn, photo
  } = req.body;

  const error = validate({
    registrationNo, dateOfRegistration, registrationValidity,
    chassisNumber, engineNumber, ownerName, vehicleMake,
    vehicleModel, manufacturingDate, fuelType, insuranceNumber, insuranceDate
  });
  if (error) return res.status(400).json({ message: error });

  try {
    // 1. Fetch current vehicle data from DB
    const existingResult = await pool.query("SELECT client_id, registration_no FROM vehicles WHERE id = $1", [id]);
    if (existingResult.rows.length === 0) return res.status(404).json({ message: "Vehicle not found" });
    
    const dbClientId = existingResult.rows[0].client_id; // Called dbClientId now
    const newClientId = req.body.clientId ? parseInt(req.body.clientId) : null;
    const vehicleRegNo = existingResult.rows[0].registration_no;

    // Logic: If user is changing assignment, check for active links
    if (String(dbClientId) !== String(newClientId)) {
      const assocCheck = await pool.query("SELECT 1 FROM associations WHERE vehicle_id = $1 LIMIT 1", [id]);
      const adminAssocCheck = await pool.query("SELECT 1 FROM admin_associations WHERE vehicle_id = $1 LIMIT 1", [id]);
      const tripCheck = await pool.query(
        "SELECT 1 FROM trips WHERE vehicle_id = $1 AND status NOT IN ('Completed', 'Cancelled') LIMIT 1",
        [vehicleRegNo]
      );

      if (assocCheck.rows.length > 0 || adminAssocCheck.rows.length > 0 || tripCheck.rows.length > 0) {
        return res.status(400).json({ 
          message: "Already a association or trip has been associated to this vehicle, please remove those and then you can edit or delete." 
        });
      }
    }

    const fields = [
      "registration_no=$1", "date_of_registration=$2", "registration_validity=$3",
      "chassis_number=$4", "engine_number=$5", "owner_name=$6", "vehicle_make=$7",
      "vehicle_model=$8", "manufacturing_date=$9", "fuel_type=$10",
      "insurance_number=$11", "insurance_date=$12", "last_puc_date=$13",
      "puc_due_on=$14"
    ];
    const params = [
      registrationNo, dateOfRegistration, registrationValidity,
      chassisNumber, engineNumber, ownerName, vehicleMake,
      vehicleModel, manufacturingDate, fuelType,
      insuranceNumber, insuranceDate,
      lastPucDate || null, pucDueOn || null
    ];

    if (role === "admin") {
      fields.push(`client_id=$${params.length + 1}`);
      params.push(newClientId);
    }

    if (photo) {
      fields.push(`photo=$${params.length + 1}`);
      params.push(stripPrefix(photo));
    }

    let ownerCheck = "";
    if (role !== "admin") {
      params.push(requesterClientId);
      ownerCheck = ` AND client_id=$${params.length}`;
    }
    params.push(id);

    const result = await pool.query(
      `UPDATE vehicles SET ${fields.join(", ")}
       WHERE id=$${params.length}${ownerCheck}
       RETURNING *`,
      params
    );

    if (result.rows.length === 0)
      return res.status(404).json({ message: "Vehicle not found or unauthorized" });

    notifyVehiclesChanged(req);
    res.json({ message: "Vehicle updated successfully", vehicle: result.rows[0] });
  } catch (err) {
    console.error("updateVehicle error:", err.message);
    handleDuplicateError(err, res);
  }
};

// DELETE VEHICLE
exports.deleteVehicle = async (req, res) => {
  const { id } = req.params;
  const { client_id } = req.currentUser;
  const role = String(req.currentUser.role).toLowerCase();
  try {
    const lookup = await pool.query("SELECT registration_no FROM vehicles WHERE id = $1", [id]);
    if (lookup.rows.length === 0) return res.status(404).json({ message: "Vehicle not found" });
    const vehicleRegNo = lookup.rows[0].registration_no;

    const assocCheck = await pool.query("SELECT 1 FROM associations WHERE vehicle_id = $1 LIMIT 1", [id]);
    const adminAssocCheck = await pool.query("SELECT 1 FROM admin_associations WHERE vehicle_id = $1 LIMIT 1", [id]);
    const tripCheck = await pool.query(
      "SELECT 1 FROM trips WHERE vehicle_id = $1 AND status NOT IN ('Completed', 'Cancelled') LIMIT 1",
      [vehicleRegNo]
    );

    if (assocCheck.rows.length > 0 || adminAssocCheck.rows.length > 0 || tripCheck.rows.length > 0) {
      return res.status(400).json({ 
        message: "Already a association or trip has been associated to this vehicle, please remove those and then you can edit or delete." 
      });
    }
    const result = role === "admin"
      ? await pool.query(
          `DELETE FROM vehicles WHERE id=$1 RETURNING id, registration_no, vehicle_make, vehicle_model`,
          [id]
        )
      : await pool.query(
          `DELETE FROM vehicles WHERE id=$1 AND client_id=$2 RETURNING id, registration_no, vehicle_make, vehicle_model`,
          [id, client_id]
        );

    if (result.rows.length === 0)
      return res.status(404).json({ message: "Vehicle not found or unauthorized" });

    notifyVehiclesChanged(req);
    res.json({ message: "Vehicle deleted successfully", vehicle: result.rows[0] });
  } catch (err) {
    console.error("deleteVehicle error:", err.message);
    res.status(500).json({ error: err.message });
  }
};

exports.importVehicles = async (req, res) => {
  const { client_id: currentClientId } = req.currentUser;
  const role = String(req.currentUser.role).toLowerCase();

  if (!req.file?.buffer) {
    return res.status(400).json({ message: "Excel file is required" });
  }

  try {
    const aliases = {
      registrationNo: ["Vehicle Reg No", "Vehicle Reg No."],
      dateOfRegistration: ["Date of Registration"],
      registrationValidity: ["Registration Validity"],
      chassisNumber: ["Chassis Number"],
      engineNumber: ["Engine Number"],
      ownerName: ["Owner Name"],
      vehicleMake: ["Vehicle Make"],
      vehicleModel: ["Vehicle Model"],
      manufacturingDate: ["Month & Year of Mfg", "Month and Year of Mfg"],
      fuelType: ["Fuel Type"],
      insuranceNumber: ["Vehicle Insurance No", "Vehicle Insurance No."],
      insuranceDate: ["Insurance Validity", "Insurance Date"],
      lastPucDate: ["Last PUC Date"],
      pucDueOn: ["PUC Due On"],
      photo: ["Vehicle Photo", "Vehicle photo"],
      clientId: ["Assigned To", "Assign To", "Assign To Client", "Client ID", "Assigned User ID"],
    };
    const rows = workbookToObjects(req.file.buffer, ["vehicles", "vehicle", "sheet1"], 0, aliases);

    const imported = [];
    const errors = [];

    if (!rows.length) {
      return res.status(400).json({
        message: "No vehicle rows found in the Excel file. Keep the header row and add vehicle rows below it.",
      });
    }

    for (const row of rows) {
      const clientId = role === "admin"
        ? toOptionalInteger(row.clientId)
        : currentClientId;

      const payload = {
        registrationNo: cleanText(row.registrationNo),
        dateOfRegistration: toDateString(row.dateOfRegistration),
        registrationValidity: toDateString(row.registrationValidity),
        chassisNumber: cleanText(row.chassisNumber),
        engineNumber: cleanText(row.engineNumber),
        ownerName: cleanText(row.ownerName),
        vehicleMake: cleanText(row.vehicleMake),
        vehicleModel: cleanText(row.vehicleModel),
        manufacturingDate: toDateString(row.manufacturingDate),
        fuelType: cleanText(row.fuelType),
        insuranceNumber: cleanText(row.insuranceNumber),
        insuranceDate: toDateString(row.insuranceDate),
        lastPucDate: toDateString(row.lastPucDate),
        pucDueOn: toDateString(row.pucDueOn),
        photo: row.photo ? cleanText(row.photo) : null,
      };

      try {
        const error = validate(payload);
        if (error) throw new Error(error);

        const result = await pool.query(
          `INSERT INTO vehicles
            (registration_no, date_of_registration, registration_validity,
             chassis_number, engine_number, owner_name, vehicle_make,
             vehicle_model, manufacturing_date, fuel_type,
             insurance_number, insurance_date, last_puc_date, puc_due_on, photo, client_id, org_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
           RETURNING *`,
          [
            payload.registrationNo,
            payload.dateOfRegistration,
            payload.registrationValidity,
            payload.chassisNumber,
            payload.engineNumber,
            payload.ownerName,
            payload.vehicleMake,
            payload.vehicleModel,
            payload.manufacturingDate,
            payload.fuelType,
            payload.insuranceNumber,
            payload.insuranceDate,
            payload.lastPucDate || null,
            payload.pucDueOn || null,
            stripPrefix(payload.photo),
            clientId,
            req.currentUser.org_id,
          ]
        );

        imported.push({ rowNumber: row.rowNumber, vehicle: result.rows[0] });
      } catch (error) {
        errors.push({ rowNumber: row.rowNumber, message: error.message });
      }
    }

    if (imported.length > 0) notifyVehiclesChanged(req);
    res.json({
      message: "Vehicle import completed",
      importedCount: imported.length,
      errorCount: errors.length,
      imported,
      errors,
    });
  } catch (err) {
    console.error("importVehicles error:", err);
    res.status(500).json({ error: err.message });
  }
};
