const bcrypt = require("bcrypt");
const pool = require("../config/db");
const nodemailer = require("nodemailer");
const { onboardingTemplate, passwordUpdatedTemplate } = require("../utils/emailTemplates");

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

let userSchemaReady = false;
const ensureUserSchema = async () => {
  if (userSchemaReady) return;
  await pool.query(`
    ALTER TABLE userdetail
    ADD COLUMN IF NOT EXISTS created_by_admin_id INTEGER
  `);
  userSchemaReady = true;
};

// CREATE USER
exports.createUser = async (req, res) => {
  const { fullName, username, email, phone, password, role, vehicleGroup } = req.body;
  const currentUser = req.currentUser || {};
  const parsedCurrentClientId = parseInt(currentUser.client_id, 10);
  const currentAdminId = Number.isInteger(parsedCurrentClientId)
    ? parsedCurrentClientId
    : null;

  if (!fullName || !username || !email || !phone || !password) {
    return res.status(400).json({
      message: "Full name, username, email, phone and password are required",
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
    return res.status(400).json({ message: "Please provide a valid email address" });
  }

  const normalizedUsername = username.trim();
  const normalizedEmail = email.trim();
  const normalizedPhone = phone.trim();
  const normalizedRole = role || "User";
  
  const isCreatorAdmin = String(currentUser.role).toLowerCase() === "admin" || String(currentUser.role).toLowerCase() === "superadmin";
  const creatorAdminId = isCreatorAdmin && String(normalizedRole).toLowerCase() !== "admin"
    ? currentAdminId
    : null;

  const targetOrgId = (String(currentUser.role).toLowerCase() === "superadmin" && String(normalizedRole).toLowerCase() === "admin")
    ? null // Will be updated to client_id below
    : (currentUser.org_id || currentAdminId);

  const normalizedFullName = fullName.trim();
  const loginRole = normalizedRole;
  const client = await pool.connect();

  try {
    await ensureUserSchema();
    await client.query("BEGIN");

    const duplicate = await client.query(
      `SELECT
         EXISTS(
           SELECT 1
           FROM userdetail
           WHERE LOWER(username) = LOWER($1)
              OR LOWER(email_address) = LOWER($2)
              OR phone_number = $3
         ) AS user_exists,
         EXISTS(
           SELECT 1
           FROM login
           WHERE LOWER(username) = LOWER($1)
         ) AS login_exists`,
      [normalizedUsername, normalizedEmail, normalizedPhone]
    );

    if (duplicate.rows[0].user_exists || duplicate.rows[0].login_exists) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        message: "Username, phone or email already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await client.query(
      `INSERT INTO userdetail 
      (full_name, username, email_address, phone_number, role, created_by_admin_id, org_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING client_id, full_name, username, email_address, phone_number, role, created_by_admin_id, org_id, created_at`,
      [normalizedFullName, normalizedUsername, normalizedEmail, normalizedPhone, normalizedRole, creatorAdminId, targetOrgId]
    );

    const newClientId = result.rows[0].client_id;

    if (targetOrgId === null) {
      await client.query(
        "UPDATE userdetail SET org_id = client_id WHERE client_id = $1",
        [newClientId]
      );
      result.rows[0].org_id = newClientId;
    }

    await client.query(
      `INSERT INTO login (username, password, role, client_id)
       VALUES ($1, $2, $3, $4)`,
      [normalizedUsername, hashedPassword, loginRole, newClientId]
    );

    await client.query("COMMIT");

    // Send onboarding email
    if (normalizedEmail) {
      try {
        const { subject, html } = onboardingTemplate({
          username: normalizedFullName,
          email: normalizedUsername,
          password,
          client_id: newClientId,
          loginUrl: process.env.APP_URL,
          mobileUrl: process.env.APP_URL,
        });

        await transporter.sendMail({
          from: `"OptiFleet Support" <${process.env.SMTP_USER}>`,
          to: normalizedEmail,
          subject,
          html,
        });
      } catch (mailErr) {
        console.error("ONBOARDING EMAIL ERROR:", mailErr);
      }
    }

    res.status(201).json({
      message: "User created successfully",
      user: result.rows[0],
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackErr) {
      console.error("USER CREATE ROLLBACK ERROR:", rollbackErr);
    }
    console.error(err);
    if (err.code === "23505") {
      return res.status(400).json({
        message: "Username, phone or email already exists",
      });
    }
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
};

// GET ALL USERS
exports.getUsers = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  try {
    await ensureUserSchema();
    let result;
    if (role === "superadmin") {
      result = await pool.query(
        `SELECT client_id, full_name, username, email_address, phone_number, role, created_by_admin_id, org_id, created_at
         FROM userdetail
         ORDER BY created_at DESC`
      );
    } else if (role === "admin") {
      result = await pool.query(
        `SELECT client_id, full_name, username, email_address, phone_number, role, created_by_admin_id, org_id, created_at
         FROM userdetail
         WHERE org_id = $1
         ORDER BY created_at DESC`,
        [currentUser.org_id]
      );
    } else {
      result = await pool.query(
        `SELECT client_id, full_name, username, email_address, phone_number, role, created_by_admin_id, org_id, created_at
         FROM userdetail WHERE client_id = $1 ORDER BY created_at DESC`,
        [currentUser.client_id]
      );
    }
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

// GET USERS CREATED BY CURRENT ADMIN FOR DEVICE ASSIGNMENT
exports.getAssignableUsers = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  if (role !== "admin" && role !== "superadmin") {
    return res.status(403).json({ message: "Only admins can assign devices to users" });
  }

  try {
    await ensureUserSchema();
    const result = role === "superadmin"
      ? await pool.query(
          `SELECT client_id, full_name, username, email_address, phone_number, role
           FROM userdetail
           WHERE LOWER(COALESCE(role, '')) IN ('user', 'client')
           ORDER BY full_name, username`
        )
      : await pool.query(
          `SELECT client_id, full_name, username, email_address, phone_number, role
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

// GET USER COUNT
exports.getUserCount = async (req, res) => {
  try {
    const result = await pool.query("SELECT COUNT(*) FROM userdetail");
    res.json({ totalUsers: parseInt(result.rows[0].count) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch user count" });
  }
};

// GET USER BY ID
exports.getUserById = async (req, res) => {
  const { client_id } = req.params;
  try {
    await ensureUserSchema();
    const result = await pool.query(
      `SELECT client_id, full_name, username, email_address, phone_number, role, created_by_admin_id, created_at
       FROM userdetail WHERE client_id = $1`,
      [client_id]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ message: "User not found" });

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

// UPDATE USER
exports.updateUser = async (req, res) => {
  const { client_id } = req.params;
  const { fullName, username, email, phone, password, role, vehicleGroup } = req.body;

  if (!fullName || !email) {
    return res.status(400).json({ message: "Full name and email are required" });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
    return res.status(400).json({ message: "Please provide a valid email address" });
  }

  try {
    const oldUser = await pool.query(
      "SELECT username FROM userdetail WHERE client_id=$1",
      [client_id]
    );

    if (oldUser.rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    const oldUsername = oldUser.rows[0].username;

    let hashedPassword = null;
    if (password) {
      hashedPassword = await bcrypt.hash(password, 10);
    }

    const result = await pool.query(
      `UPDATE userdetail
       SET full_name=$1, username=$2, email_address=$3, phone_number=$4, role=$5
       WHERE client_id=$6
       RETURNING client_id, full_name, username, email_address, phone_number, role, created_at`,
      [fullName, username, email || null, phone, role, client_id]
    );

    if (hashedPassword) {
      await pool.query(
        `UPDATE login
         SET username=$1, role=$2, password=$3
         WHERE username=$4 OR client_id=$5`,
        [username, role, hashedPassword, oldUsername, client_id]
      );

      if (email) {
        try {
          const updatedUser = result.rows[0];
          const { subject, html } = passwordUpdatedTemplate({
            username: updatedUser.full_name || username,
            email: updatedUser.username || username,
            password,
            client_id: updatedUser.client_id,
            loginUrl: process.env.APP_URL || process.env.FRONTEND_URL,
          });

          await transporter.sendMail({
            from: `"OptiFleet Support" <${process.env.SMTP_USER}>`,
            to: email,
            subject,
            html,
          });
        } catch (mailErr) {
          console.error("PASSWORD UPDATE EMAIL ERROR:", mailErr);
        }
      }
    } else {
      await pool.query(
        `UPDATE login
         SET username=$1, role=$2
         WHERE username=$3 OR client_id=$4`,
        [username, role, oldUsername, client_id]
      );
    }

    res.json({
      message: "User updated successfully",
      user: result.rows[0],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

// DELETE USER
exports.deleteUser = async (req, res) => {
  const { client_id } = req.params;
  const client = await pool.connect();

  try {
    await ensureUserSchema();
    await client.query("BEGIN");

    const userResult = await client.query(
      "SELECT username FROM userdetail WHERE client_id = $1",
      [client_id]
    );

    if (userResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "User not found" });
    }

    const { username } = userResult.rows[0];

    const removedAssociations = await client.query(
      "DELETE FROM associations WHERE client_id = $1",
      [client_id]
    );

    const unassignedDevices = await client.query(
      `UPDATE device_tb_mapping
       SET associated_user_id = NULL,
           updated_at = NOW()
       WHERE associated_user_id = $1`,
      [client_id]
    );

    const unassignedVehicles = await client.query(
      "UPDATE vehicles SET client_id = NULL WHERE client_id = $1",
      [client_id]
    );

    const unassignedDrivers = await client.query(
      "UPDATE drivers SET client_id = NULL WHERE client_id = $1",
      [client_id]
    );

    await client.query(
      "DELETE FROM login WHERE username = $1 OR client_id = $2",
      [username, client_id]
    );

    const result = await client.query(
      "DELETE FROM userdetail WHERE client_id = $1 RETURNING *",
      [client_id]
    );

    await client.query("COMMIT");

    res.json({
      message: "User deleted successfully",
      user: result.rows[0],
      unassigned: {
        devices: unassignedDevices.rowCount,
        vehicles: unassignedVehicles.rowCount,
        drivers: unassignedDrivers.rowCount,
        associations: removedAssociations.rowCount,
      },
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackErr) {
      console.error("USER DELETE ROLLBACK ERROR:", rollbackErr);
    }
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
};

// GET ALL CLIENTS (for admin dropdowns)
exports.getClients = async (req, res) => {
  const currentUser = req.currentUser || {};
  const role = String(currentUser.role).toLowerCase();
  try {
    let result;
    if (role === "superadmin") {
      result = await pool.query(
        `SELECT client_id AS id, full_name AS name
         FROM userdetail
         WHERE LOWER(role) != 'admin'
         ORDER BY full_name ASC`
      );
    } else {
      result = await pool.query(
        `SELECT client_id AS id, full_name AS name
         FROM userdetail
         WHERE LOWER(role) != 'admin'
           AND org_id = $1
         ORDER BY full_name ASC`,
        [currentUser.org_id]
      );
    }
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};
