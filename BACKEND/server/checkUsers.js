const pool = require('./config/db');
(async () => {
  try {
    const users = await pool.query("SELECT client_id, org_id, role, username, full_name FROM userdetail ORDER BY client_id LIMIT 50");
    console.log('USER_COUNT', users.rowCount);
    console.table(users.rows);
    const admins = await pool.query("SELECT client_id, org_id, role, username, full_name FROM userdetail WHERE LOWER(role) = 'admin' OR LOWER(role) = 'superadmin' ORDER BY client_id");
    console.log('ADMIN_COUNT', admins.rowCount);
    console.table(admins.rows);
  } catch (err) { console.error(err); }
  process.exit();
})();
