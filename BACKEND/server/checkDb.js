const pool = require('./config/db');
(async () => {
  try {
    const vehicles = await pool.query('SELECT id, registration_no, client_id, org_id FROM vehicles LIMIT 20');
    console.log('VEHICLE_COUNT', vehicles.rowCount);
    console.log(vehicles.rows);
    const trips = await pool.query('SELECT id, trip_id, vehicle_id, driver_name, distance_km, created_at FROM trips ORDER BY created_at DESC LIMIT 20');
    console.log('TRIP_COUNT', trips.rowCount);
    console.log(trips.rows);
    const tracking = await pool.query('SELECT vehicle_id, created_at, trip_status, speed, driver_name FROM vehicle_tracking ORDER BY created_at DESC LIMIT 20');
    console.log('TRACK_COUNT', tracking.rowCount);
    console.log(tracking.rows);
  } catch (err) {
    console.error(err);
  } finally {
    process.exit();
  }
})();
