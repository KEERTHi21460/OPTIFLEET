const pool = require('../config/db');

const getSafeValue = (value) => (value === null || value === undefined ? '' : String(value));

const escapeCsvValue = (value) => {
  const safe = getSafeValue(value);
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
};

const buildCsvContent = (columns, rows) => {
  const header = columns.join(',');
  const body = rows
    .map((row) => columns.map((column) => escapeCsvValue(row[column])).join(','))
    .join('\n');

  if (!body) {
    return `${header}\n`;
  }

  return `${header}\n${body}`;
};

const addScopeFilter = (req, whereParts, params, alias = 'v') => {
  const role = String(req.currentUser?.role || '').toLowerCase();
  if (role === 'superadmin') return;

  if (role === 'admin') {
    params.push(req.currentUser.org_id);
    whereParts.push(`${alias}.org_id = $${params.length}`);
    return;
  }

  params.push(req.currentUser.client_id);
  whereParts.push(`${alias}.client_id = $${params.length}`);
};

const buildOfflineVehiclesReport = async (req, offlineDays) => {
  const days = Number(offlineDays) || 3;
  const whereParts = [
    `(vt.last_seen IS NULL OR vt.last_seen < NOW() - ($1::int * INTERVAL '1 day'))`,
  ];
  const params = [days];
  addScopeFilter(req, whereParts, params, 'v');

  const result = await pool.query(
    `SELECT
       v.registration_no AS vehicle,
       v.vehicle_make,
       v.vehicle_model,
       u.full_name AS assigned_to_name,
       vt.last_seen,
       CASE
         WHEN vt.last_seen IS NULL THEN NULL
         ELSE ROUND(EXTRACT(EPOCH FROM (NOW() - vt.last_seen)) / 86400, 2)
       END AS days_offline,
       CASE
         WHEN vt.last_seen IS NULL THEN 'No telemetry received'
         ELSE 'Offline beyond selected threshold'
       END AS issue
     FROM vehicles v
     LEFT JOIN userdetail u ON u.client_id = v.client_id
     LEFT JOIN LATERAL (
       SELECT created_at AS last_seen
       FROM vehicle_tracking
       WHERE vehicle_id = v.registration_no
       ORDER BY created_at DESC
       LIMIT 1
     ) vt ON true
     WHERE ${whereParts.join(' AND ')}
     ORDER BY vt.last_seen NULLS FIRST, v.registration_no`,
    params
  );

  return {
    filename: 'offline-vehicles-report.csv',
    columns: ['vehicle', 'vehicle_make', 'vehicle_model', 'assigned_to_name', 'last_seen', 'days_offline', 'issue'],
    rows: result.rows,
  };
};

const buildVehicleAnalyticsReport = async (req) => {
  const whereParts = [];
  const params = [];
  addScopeFilter(req, whereParts, params, 'v');

  const whereClause = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';

  const result = await pool.query(
    `SELECT
       v.registration_no AS vehicle,
       u.full_name AS assigned_to_name,
       vt.driver_name AS current_driver,
       vt.trip_status,
       vt.speed,
       vt.last_seen,
       COALESCE(SUM(t.distance_km), 0) AS total_distance_km,
       COUNT(t.id) AS trip_count_last_7d
     FROM vehicles v
     LEFT JOIN userdetail u ON u.client_id = v.client_id
     LEFT JOIN LATERAL (
       SELECT lat, lng, speed, driver_name, trip_status, created_at AS last_seen
       FROM vehicle_tracking
       WHERE vehicle_id = v.registration_no
       ORDER BY created_at DESC
       LIMIT 1
     ) vt ON true
     LEFT JOIN trips t
       ON t.vehicle_id = v.registration_no
      AND t.created_at >= NOW() - INTERVAL '7 days'
     ${whereClause}
     GROUP BY v.registration_no, u.full_name, vt.driver_name, vt.trip_status, vt.speed, vt.last_seen
     ORDER BY v.registration_no`,
    params
  );

  return {
    filename: 'vehicle-analytics-report.csv',
    columns: ['vehicle', 'assigned_to_name', 'current_driver', 'trip_status', 'speed', 'last_seen', 'total_distance_km', 'trip_count_last_7d'],
    rows: result.rows,
  };
};

const buildReportRows = async ({ reportId, vehicle, driver, dateFrom, dateTo, geofenceFrom, geofenceTo, offlineDays }, req) => {
  const normalizedVehicle = String(vehicle || '').trim();
  const normalizedDriver = String(driver || '').trim();
  const normalizedGeofenceFrom = String(geofenceFrom || '').trim();
  const normalizedGeofenceTo = String(geofenceTo || '').trim();

  switch (reportId) {
    case 'vehicle-halt':
      return {
        filename: 'vehicle-halt-report.csv',
        columns: ['vehicle', 'start_time', 'end_time', 'duration_minutes', 'location'],
        rows: [
          {
            vehicle: normalizedVehicle || 'All vehicles',
            start_time: dateFrom || '',
            end_time: dateTo || '',
            duration_minutes: '0',
            location: 'No halt data available',
          },
        ],
      };
    case 'driver-trip':
      return {
        filename: 'driver-trip-report.csv',
        columns: ['driver', 'vehicle', 'start_time', 'end_time', 'distance_km', 'incidents'],
        rows: [
          {
            driver: normalizedDriver || 'All drivers',
            vehicle: normalizedVehicle || 'All vehicles',
            start_time: dateFrom || '',
            end_time: dateTo || '',
            distance_km: '0',
            incidents: '0',
          },
        ],
      };
    case 'vehicle-trip':
      return {
        filename: 'vehicle-trip-report.csv',
        columns: ['vehicle', 'driver', 'start_time', 'end_time', 'distance_km', 'incidents'],
        rows: [
          {
            vehicle: normalizedVehicle || 'All vehicles',
            driver: normalizedDriver || 'All drivers',
            start_time: dateFrom || '',
            end_time: dateTo || '',
            distance_km: '0',
            incidents: '0',
          },
        ],
      };
    case 'trip-geofence':
      return {
        filename: 'trip-geofence-report.csv',
        columns: ['from_geofence', 'to_geofence', 'date_range', 'trip_count'],
        rows: [
          {
            from_geofence: normalizedGeofenceFrom || 'All',
            to_geofence: normalizedGeofenceTo || 'All',
            date_range: `${dateFrom || ''} to ${dateTo || ''}`,
            trip_count: '0',
          },
        ],
      };
    case 'offline-vehicles':
      return await buildOfflineVehiclesReport(req, offlineDays);
    case 'vehicle-analytics':
      return await buildVehicleAnalyticsReport(req);
    case 'vehicle-scorecard':
      return {
        filename: 'vehicle-scorecard-report.csv',
        columns: ['vehicle', 'score', 'safety', 'utilisation', 'efficiency'],
        rows: [
          {
            vehicle: normalizedVehicle || 'All vehicles',
            score: '0',
            safety: '0',
            utilisation: '0',
            efficiency: '0',
          },
        ],
      };
    default:
      return {
        filename: 'report.csv',
        columns: ['report_id', 'status'],
        rows: [{ report_id: reportId, status: 'unsupported' }],
      };
  }
};

const generateReport = async (req, res) => {
  try {
    const payload = req.body || {};
    const { reportId } = payload;

    if (!reportId) {
      return res.status(400).json({ message: 'reportId is required' });
    }

    const { filename, columns, rows } = await buildReportRows(payload, req);
    const csv = buildCsvContent(columns, rows);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csv);
  } catch (error) {
    console.error('generateReport error:', error.message);
    res.status(500).json({ message: 'Failed to generate report' });
  }
};

module.exports = {
  generateReport,
  buildCsvContent,
};

