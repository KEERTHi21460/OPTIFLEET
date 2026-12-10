const pool = require("./config/db");
const bcrypt = require("bcrypt");

const seedSuperAdmin = async () => {
  try {
    const res = await pool.query("SELECT * FROM userdetail WHERE LOWER(role) = 'superadmin' LIMIT 1");
    if (res.rows.length > 0) {
      console.log("Super Admin already exists:", res.rows[0].username);
      return;
    }
    
    // Create new super admin
    const hashedPassword = await bcrypt.hash("superadmin123", 10);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const userRes = await client.query(
        `INSERT INTO userdetail (full_name, username, email_address, phone_number, role)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING client_id`
        ,["Super Administrator", "superadmin", "superadmin@optifleet.com", "1234567890", "superadmin"]
      );
      const newClientId = userRes.rows[0].client_id;
      
      // Update org_id to own client_id
      await client.query(
        "UPDATE userdetail SET org_id = client_id WHERE client_id = $1",
        [newClientId]
      );
      
      await client.query(
        `INSERT INTO login (username, password, role, client_id)
         VALUES ($1, $2, $3, $4)`,
        ["superadmin", hashedPassword, "superadmin", newClientId]
      );
      await client.query("COMMIT");
      console.log("✅ Super Admin created successfully!");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error("Failed to seed super admin:", err.message);
  } finally {
    pool.end();
  }
};

seedSuperAdmin();
