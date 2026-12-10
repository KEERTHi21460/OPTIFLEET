const pool = require("../config/db");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const STATUS_COLUMNS = ["status", "active", "is_active", "enabled", "disabled"];
const statusColumnCache = new Map();
const { onboardingTemplate } = require("../utils/emailTemplates");

const getStatusColumns = async (tableName) => {
  if (statusColumnCache.has(tableName)) return statusColumnCache.get(tableName);

  const result = await pool.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = $1
       AND column_name = ANY($2)`,
    [tableName, STATUS_COLUMNS]
  );

  const columns = result.rows.map((row) => row.column_name);
  statusColumnCache.set(tableName, columns);
  return columns;
};

const buildStatusSelect = (columns) =>
  columns.length ? `, ${columns.map((column) => `"${column}"`).join(", ")}` : "";

const isInactiveRow = (row) => {
  if (!row) return false;

  if (row.disabled === true || row.disabled === "true" || row.disabled === 1) return true;

  for (const column of ["active", "is_active", "enabled"]) {
    if (row[column] === false || row[column] === "false" || row[column] === 0) return true;
  }

  if (row.status !== undefined && row.status !== null) {
    const status = String(row.status).trim().toLowerCase();
    return ["inactive", "disabled", "deactivated", "blocked", "false", "0"].includes(status);
  }

  return false;
};

exports.register = async (req, res) => {
  const { username, password, role, client_id } = req.body;

  if (!username || !password) {
    return res.status(400).json({ message: "Username and password are required" });
  }

  try {
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    const result = await pool.query(
      `INSERT INTO login (username, password, role, client_id) 
       VALUES ($1, $2, $3, $4) 
       RETURNING id, username, role, client_id, created_at`,
      [username, hashedPassword, role || "Admin", client_id || null]
    );

    return res.status(201).json({
      message: "User registered successfully",
      user: result.rows[0],
    });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(400).json({ message: "Username already exists" });
    }
    console.error("REGISTER ERROR:", err);
    return res.status(500).json({ error: "Database error occurred" });
  }
};

exports.login = async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ message: "Username and password are required" });
  }

  try {
    const loginStatusColumns = await getStatusColumns("login");
    const result = await pool.query(
      `SELECT l.id, l.username, l.password, l.role, l.client_id, 
              COALESCE(NULLIF(u.email_address, ''), '') AS email,
              COALESCE(NULLIF(u.phone_number, ''), '') AS phone${buildStatusSelect(loginStatusColumns)}
       FROM login l
       LEFT JOIN userdetail u ON u.client_id = l.client_id OR u.username = l.username
       WHERE l.username = $1
       LIMIT 1`,
      [username]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const user = result.rows[0];

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    if (isInactiveRow(user)) {
      return res.status(403).json({ message: "Account is inactive" });
    }

    await pool.query(
      `UPDATE login SET last_login = NOW() WHERE id = $1`,
      [user.id]
    );

    return res.json({
      message: "Login successful",
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        phone: user.phone,
        role: user.role,
        client_id: user.client_id, 
      },
    });
  } catch (err) {
    console.error("LOGIN ERROR:", err);
    return res.status(500).json({ error: "Database error occurred" });
  }
};

exports.validateSession = async (req, res) => {
  const { id, username, role, client_id } = req.body;

  if (!id || !username || !role) {
    return res.status(401).json({ valid: false, message: "Invalid session" });
  }

  try {
    const loginStatusColumns = await getStatusColumns("login");
    const userStatusColumns = await getStatusColumns("userdetail");

    const loginResult = await pool.query(
      `SELECT id, username, role, client_id${buildStatusSelect(loginStatusColumns)}
       FROM login
       WHERE id = $1 AND username = $2`,
      [id, username]
    );

    if (loginResult.rows.length === 0) {
      return res.status(401).json({ valid: false, message: "Session expired" });
    }

    const loginUser = loginResult.rows[0];
    const savedRole = String(role).toLowerCase();
    const dbRole = String(loginUser.role).toLowerCase();
    const savedClientId = client_id == null || client_id === "" ? null : Number(client_id);
    const dbClientId = loginUser.client_id == null ? null : Number(loginUser.client_id);

    if (savedRole !== dbRole || savedClientId !== dbClientId || isInactiveRow(loginUser)) {
      return res.status(401).json({ valid: false, message: "Session expired" });
    }

    let email = "";
    let phone = "";

    if (dbClientId !== null || dbRole === "user") {
      const userResult = await pool.query(
        `SELECT client_id, username,
                COALESCE(NULLIF(email_address, ''), '') AS email,
                COALESCE(NULLIF(phone_number, ''), '') AS phone${buildStatusSelect(userStatusColumns)}
         FROM userdetail
         WHERE client_id = $1 OR username = $2
         LIMIT 1`,
        [dbClientId, username]
      );

      if (userResult.rows.length === 0 || isInactiveRow(userResult.rows[0])) {
        return res.status(401).json({ valid: false, message: "Session expired" });
      }

      email = userResult.rows[0].email || "";
      phone = userResult.rows[0].phone || "";
    } else {
      const userResult = await pool.query(
        `SELECT COALESCE(NULLIF(email_address, ''), '') AS email,
                COALESCE(NULLIF(phone_number, ''), '') AS phone
         FROM userdetail
         WHERE username = $1
         LIMIT 1`,
        [username]
      );
      if (userResult.rows.length > 0) {
        email = userResult.rows[0].email || "";
        phone = userResult.rows[0].phone || "";
      }
    }

    return res.json({ 
      valid: true, 
      user: { email, phone } 
    });
  } catch (err) {
    console.error("SESSION VALIDATION ERROR:", err);
    return res.status(500).json({ valid: false, error: "Database error occurred" });
  }
};



// ── SMTP transporter ──────────────────────────────────────────
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,       // e.g. smtp.gmail.com
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,                     // true for port 465
  auth: {
    user: process.env.SMTP_USER,     // your email
    pass: process.env.SMTP_PASS,     // app password
  },
});

// ── FORGOT PASSWORD ───────────────────────────────────────────
exports.forgotPassword = async (req, res) => {
  const { email } = req.body;

  if (!email) return res.status(400).json({ message: "Email is required" });

  try {
    // Check if user exists with that email
    const result = await pool.query(
  `SELECT l.id, l.username
   FROM login l
   JOIN userdetail u ON u.client_id = l.client_id OR u.username = l.username
   WHERE u.email_address = $1
   LIMIT 1`,
  [email]
);

    // Always return success to prevent user enumeration attacks
    if (result.rows.length === 0) {
  return res.status(404).json({ message: "No account found with that email address." });
}

    const user = result.rows[0];

    // Generate secure token
    const token = crypto.randomBytes(32).toString("hex");
    const expiry = new Date(Date.now() + 60 * 60 * 1000); 

    // Store token in DB
    await pool.query(
      `UPDATE login SET reset_token = $1, reset_token_expiry = $2 WHERE id = $3`,
      [token, expiry, user.id]
    );

    // Build reset URL (points to your frontend)
    const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${token}`;

    // Send email
    await transporter.sendMail({
      from: `"OptiFleet Support" <${process.env.SMTP_USER}>`,
      to: email,
      subject: "Password Reset Request",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto;">
          <h2 style="color: #0066FF;">OptiFleet Password Reset</h2>
          <p>Hi <strong>${user.username}</strong>,</p>
          <p>We received a request to reset your password. Click the button below:</p>
          <a href="${resetUrl}" style="
            display: inline-block; padding: 14px 28px;
            background: linear-gradient(135deg, #00D1FF, #0066FF);
            color: white; border-radius: 8px; text-decoration: none;
            font-weight: bold; margin: 16px 0;
          ">Reset Password</a>
          <p style="color: #888; font-size: 13px;">
            This link expires in <strong>1 hour</strong>. 
            If you didn't request this, ignore this email.
          </p>
        </div>
      `,
    });

    return res.json({ message: "If that email exists, a reset link has been sent." });
  } catch (err) {
    console.error("FORGOT PASSWORD ERROR:", err);
    return res.status(500).json({ error: "Server error" });
  }
};

// ── RESET PASSWORD ────────────────────────────────────────────
exports.resetPassword = async (req, res) => {
  const { token, newPassword } = req.body;

  if (!token || !newPassword) {
    return res.status(400).json({ message: "Token and new password are required" });
  }

  try {
    const result = await pool.query(
      `SELECT id FROM login 
       WHERE reset_token = $1 AND reset_token_expiry > NOW()`,
      [token]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ message: "Invalid or expired reset token" });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await pool.query(
      `UPDATE login 
       SET password = $1, reset_token = NULL, reset_token_expiry = NULL 
       WHERE id = $2`,
      [hashedPassword, result.rows[0].id]
    );

    return res.json({ message: "Password reset successfully" });
  } catch (err) {
    console.error("RESET PASSWORD ERROR:", err);
    return res.status(500).json({ error: "Server error" });
  }
};


exports.sendOnboardingEmail = async (req, res) => {
  const { username, email, password, client_id } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ message: "Username, email, and password are required" });
  }

  try {
    const { subject, html } = onboardingTemplate({
      username,
      email,
      password,
      client_id,
      loginUrl: process.env.FRONTEND_URL,
      mobileUrl: "http://vtsweb.neogeoinfo.in:8585/",
    });

    await transporter.sendMail({
      from: `"OptiFleet Support" <${process.env.SMTP_USER}>`,
      to: email,
      subject,
      html,
    });

    return res.json({ message: "Onboarding email sent successfully" });
  } catch (err) {
    console.error("ONBOARDING EMAIL ERROR:", err);
    return res.status(500).json({ error: "Failed to send onboarding email" });
  }
};