require("dotenv").config();

const { Pool } = require("pg");

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: String(process.env.DB_PASSWORD),
  port: process.env.DB_PORT,

  // Pool settings
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,

  // Prevent ECONNRESET on idle connections
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});

// Handle unexpected errors on idle clients — prevents server crash
pool.on("error", (err) => {
  console.error("❌ Unexpected DB pool error:", err.message);
});

const verifyDatabaseConnection = async () => {
  const result = await pool.query(
  `SELECT current_user, current_database(), inet_server_addr()::text AS server_address,
          inet_server_port() AS server_port, NOW() AS checked_at`
  );
  const identity = result.rows[0];
  console.log("✅ DATABASE CONNECTED", {
    user: identity.current_user,
    database: identity.current_database,
    host: identity.server_address,
    port: identity.server_port,
  });
};

const ensureAssociationDriverConstraint = async () => {
  try {
    await pool.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_name = 'associations'
        ) THEN
          IF EXISTS (
            SELECT 1
            FROM information_schema.table_constraints
            WHERE table_schema = 'public'
              AND table_name = 'associations'
              AND constraint_name = 'unique_vehicle_device'
          ) THEN
            ALTER TABLE associations DROP CONSTRAINT unique_vehicle_device;
          END IF;

          IF NOT EXISTS (
            SELECT 1
            FROM information_schema.table_constraints
            WHERE table_schema = 'public'
              AND table_name = 'associations'
              AND constraint_name = 'unique_vehicle_device_driver'
          ) THEN
            ALTER TABLE associations
            ADD CONSTRAINT unique_vehicle_device_driver UNIQUE (vehicle_id, device_id, driver_id);
          END IF;
        END IF;
      END $$;
    `);
  } catch (err) {
    console.error("Failed to update association uniqueness constraint:", err.message);
  }
};

const ensureOrganizationColumns = async () => {
  try {
    await pool.query(`
      ALTER TABLE userdetail ADD COLUMN IF NOT EXISTS org_id INTEGER;
      ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS org_id INTEGER;
      ALTER TABLE drivers ADD COLUMN IF NOT EXISTS org_id INTEGER;
      
      -- Support phone numbers with country codes (up to 15 chars)
      ALTER TABLE userdetail ALTER COLUMN phone_number TYPE VARCHAR(15);
      ALTER TABLE devices ALTER COLUMN mobile_number TYPE VARCHAR(15);
    `);

    // Backfill org_id for userdetail (default to own client_id if not set)
    await pool.query(`
      UPDATE userdetail SET org_id = client_id WHERE org_id IS NULL;
    `);

    // Backfill org_id for vehicles and drivers by looking up their assigned client's org_id
    // Fallback: If unassigned, default to the first Admin's org_id (useful for dev database imports)
    await pool.query(`
      UPDATE vehicles v
      SET org_id = COALESCE(
        (SELECT org_id FROM userdetail u WHERE u.client_id = v.client_id),
        v.client_id,
        (SELECT org_id FROM userdetail u WHERE LOWER(u.role) = 'admin' LIMIT 1)
      )
      WHERE v.org_id IS NULL;
    `);

    await pool.query(`
      UPDATE drivers d
      SET org_id = COALESCE(
        (SELECT org_id FROM userdetail u WHERE u.client_id = d.client_id),
        d.client_id,
        (SELECT org_id FROM userdetail u WHERE LOWER(u.role) = 'admin' LIMIT 1)
      )
      WHERE d.org_id IS NULL;
    `);

    console.log("✅ Organization schema check and backfill completed.");
  } catch (err) {
    console.error("❌ Failed to verify organization schema:", err.message);
  }
};

const ensureDeviceSchema = async () => {
  try {
    await pool.query(`
      ALTER TABLE userdetail ADD COLUMN IF NOT EXISTS created_by_admin_id INTEGER;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS device_tb_mapping (
        id BIGSERIAL PRIMARY KEY,
        imei_number VARCHAR(20) NOT NULL UNIQUE,
        device_id VARCHAR(50) NOT NULL UNIQUE,
        associated_user_id INTEGER REFERENCES userdetail(client_id),
        admin_id INTEGER REFERENCES userdetail(client_id),
        thingsboard_device_id VARCHAR(100) NOT NULL UNIQUE,
        tb_access_token TEXT NOT NULL,
        created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
      );
    `);

    await pool.query(`
      ALTER TABLE device_tb_mapping ALTER COLUMN associated_user_id DROP NOT NULL;
    `);

    try {
      await pool.query(`ALTER TABLE device_tb_mapping ALTER COLUMN admin_id DROP NOT NULL;`);
    } catch (e) {
      // Ignore if not applicable
    }

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_device_tb_mapping_admin_id ON device_tb_mapping(admin_id);
      CREATE INDEX IF NOT EXISTS idx_device_tb_mapping_user_id ON device_tb_mapping(associated_user_id);
    `);

    await pool.query(`
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS org_id INTEGER;
    `);

    // Backfill client_id and org_id for existing devices in devices table
    // Fallback: If mapping is missing or unassigned, default to first Admin's org_id
    await pool.query(`
      UPDATE devices d
      SET client_id = COALESCE(d.client_id, m.associated_user_id),
          org_id = COALESCE(
            d.org_id,
            u_assoc.org_id,
            u_admin.org_id,
            (SELECT org_id FROM userdetail u WHERE LOWER(u.role) = 'admin' LIMIT 1)
          )
      FROM device_tb_mapping m
      LEFT JOIN userdetail u_assoc ON u_assoc.client_id = m.associated_user_id
      LEFT JOIN userdetail u_admin ON u_admin.client_id = m.admin_id
      WHERE m.device_id = d.device_id
        AND (d.client_id IS NULL OR d.org_id IS NULL)
    `);

    // Ensure devices without any mapping are also assigned to first Admin's org_id
    await pool.query(`
      UPDATE devices d
      SET org_id = COALESCE(
        d.org_id,
        (SELECT org_id FROM userdetail u WHERE u.client_id = d.client_id),
        (SELECT org_id FROM userdetail u WHERE LOWER(u.role) = 'admin' LIMIT 1)
      )
      WHERE d.org_id IS NULL;
    `);

    console.log("✅ Device schema check and backfill completed.");
  } catch (err) {
    console.error("❌ Failed to verify device schema:", err.message);
  }
};

const ensureDatabaseIndexes = async () => {
  try {
    // 1. Index on vehicle_tracking for lateral join query used in getVehicles
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_vehicle_tracking_latest 
      ON vehicle_tracking (vehicle_id, created_at DESC);
    `);
    
    // 2. Indexes on admin_associations lookup columns
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_admin_associations_vehicle_id ON admin_associations (vehicle_id);
      CREATE INDEX IF NOT EXISTS idx_admin_associations_device_id ON admin_associations (device_id);
    `);

    // 3. Indexes on associations lookup columns
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_associations_vehicle_id ON associations (vehicle_id);
      CREATE INDEX IF NOT EXISTS idx_associations_device_id ON associations (device_id);
      CREATE INDEX IF NOT EXISTS idx_associations_driver_id ON associations (driver_id);
    `);

    // 4. Index on trips lookup columns for status checks in update/delete operations
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_trips_vehicle_id_status ON trips (vehicle_id, status);
    `);

    console.log("✅ Database indexes created/verified successfully.");
  } catch (err) {
    console.error("❌ Failed to create database indexes:", err.message);
  }
};

const initDb = async () => {
  await verifyDatabaseConnection();
  await ensureAssociationDriverConstraint();
  await ensureOrganizationColumns();
  await ensureDeviceSchema();
  await ensureDatabaseIndexes();
  console.log("✅ All DB migrations and backfills completed successfully.");
};

const ready = initDb().catch((err) => {
  console.error("❌ DATABASE INITIALIZATION FAILED:", err.message);
  throw err;
});

module.exports = pool;
module.exports.ready = ready;


