const { Pool } = require("pg");
const dotenv = require("dotenv");

dotenv.config();

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: String(process.env.DB_PASSWORD),
  port: process.env.DB_PORT,
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false,
});

async function main() {
  try {
    console.log("Database connection configured to:", process.env.DB_HOST, "DB Name:", process.env.DB_NAME);
    
    const devices = await pool.query("SELECT id, device_id, mobile_number, imei_number, client_id, org_id FROM devices");
    console.log("\n--- Devices (devices) ---");
    console.table(devices.rows);

    const vehicles = await pool.query("SELECT id, registration_no, client_id, org_id FROM vehicles");
    console.log("\n--- Vehicles (vehicles) ---");
    console.table(vehicles.rows);

    const users = await pool.query("SELECT client_id, username, role, org_id FROM userdetail");
    console.log("\n--- Users (userdetail) ---");
    console.table(users.rows);
    
    const adminAssoc = await pool.query("SELECT * FROM admin_associations");
    console.log("\n--- Admin Associations (admin_associations) ---");
    console.table(adminAssoc.rows);

  } catch (error) {
    console.error("Error inspecting database:", error);
  } finally {
    await pool.end();
  }
}

main();
