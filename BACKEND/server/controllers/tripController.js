const pool = require("../config/db");
const axios = require("axios");

const ORS_KEY       = "eyJvcmciOiI1YjNjZTM1OTc4NTExMTAwMDFjZjYyNDgiLCJpZCI6ImJjZjE3NDljOGI4NTRiZGJhOTgzMTdlYmU2MDUwODY0IiwiaCI6Im11cm11cjY0In0=";
const ORS_URL       = "https://api.openrouteservice.org/v2/directions/driving-car";
const NOMINATIM_URL = "https://nominatim.openstreetmap.org";

let io;
exports.setIO = (socketIO) => { io = socketIO; };

// ─────────────────────────────────────────────
// DEVIATION CONFIGzz
// ─────────────────────────────────────────────

const DEVIATION_THRESHOLD_M = 70;
const GPS_BUFFER_SIZE       = 5;
const COOLDOWN_MS           = 5 * 60 * 1000;
const IDLE_STATUSES         = new Set(["idle"]);

// NOTE: there used to be an in-memory `alertState` Map here that tracked
// { lastAlertAt, isDeviating } per vehicle. It has been removed — the
// `trip_alerts` table (is_resolved / alerted_at) is now the single source
// of truth for "is this vehicle currently deviating", so the deviation
// check below queries the DB instead of trusting process memory. This
// makes restore-to-route resolution survive idle-status transitions,
// server restarts, and multiple Node instances, none of which the old
// in-memory flag could survive.
const gpsBuffer  = {};
let tripCoordinateSchemaReady = false;

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────

const generateTripId = async () => {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const result  = await pool.query(
    "SELECT COUNT(*) FROM trips WHERE DATE(created_at) = CURRENT_DATE"
  );
  const seq = String(parseInt(result.rows[0].count) + 1).padStart(4, "0");
  return `TRIP-${dateStr}-${seq}`;
};

const formatDuration = (seconds) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

const haversine = (lat1, lng1, lat2, lng2) => {
  const R     = 6_371_000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat  = toRad(lat2 - lat1);
  const dLng  = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const ensureTripCoordinateSchema = async () => {
  if (tripCoordinateSchemaReady) return;

  await pool.query(`
    ALTER TABLE trips
    ADD COLUMN IF NOT EXISTS start_lat NUMERIC(10,7),
    ADD COLUMN IF NOT EXISTS start_lng NUMERIC(10,7),
    ADD COLUMN IF NOT EXISTS end_lat NUMERIC(10,7),
    ADD COLUMN IF NOT EXISTS end_lng NUMERIC(10,7)
  `);

  tripCoordinateSchemaReady = true;
};

const toNullableCoordinate = (value) => {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const formatCoordinatePlace = (lat, lng) => {
  if (lat === null || lng === null) return null;
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
};

const normalizePlace = (place, lat, lng) => {
  const trimmed = String(place || "").trim();
  return trimmed || formatCoordinatePlace(lat, lng);
};

const parseNumericId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const normalizeTelemetryStatus = (status) =>
  String(status || "").trim().toLowerCase();

const isIdleTelemetryStatus = (status) =>
  IDLE_STATUSES.has(normalizeTelemetryStatus(status));

const isAdminRequest = (req) => {
  const role = String(req.currentUser?.role || "").toLowerCase();
  return role === "admin" || role === "superadmin";
};

const isSuperAdmin = (req) => {
  const role = String(req.currentUser?.role || "").toLowerCase();
  return role === "superadmin";
};

const isAdmin = (req) => {
  const role = String(req.currentUser?.role || "").toLowerCase();
  return role === "admin";
};

const getAdminOrgId = (req) => {
  return req.currentUser?.org_id || null;
};

const getCurrentClientId = (req) => {
  const clientId = Number(req.currentUser?.client_id);
  return Number.isInteger(clientId) && clientId > 0 ? clientId : null;
};

const tripAccessCondition = (tripAlias, clientParamIndex) => `
  EXISTS (
    SELECT 1
    FROM associations scope_association
    JOIN vehicles scope_vehicle ON scope_vehicle.id = scope_association.vehicle_id
    JOIN drivers scope_driver ON scope_driver.id = scope_association.driver_id
    WHERE scope_vehicle.registration_no = ${tripAlias}.vehicle_id
      AND scope_vehicle.client_id = $${clientParamIndex}
      AND scope_association.client_id = $${clientParamIndex}
      AND scope_driver.client_id = $${clientParamIndex}
      AND COALESCE(scope_association.status, true) = true
      AND (
        scope_driver.id = ${tripAlias}.driver_id
        OR scope_driver.driver_name = ${tripAlias}.driver_name
      )
  )`;

const tripAdminAccessCondition = (tripAlias, orgParamIndex) => `
  EXISTS (
    SELECT 1
    FROM vehicles scope_vehicle
    WHERE scope_vehicle.registration_no = ${tripAlias}.vehicle_id
      AND scope_vehicle.org_id = $${orgParamIndex}
  )`;

const addTripAccessFilter = (req, whereParts, params, tripAlias = "t") => {
  if (isSuperAdmin(req)) return;

  if (isAdmin(req)) {
    params.push(getAdminOrgId(req));
    whereParts.push(tripAdminAccessCondition(tripAlias, params.length));
  } else {
    params.push(getCurrentClientId(req));
    whereParts.push(tripAccessCondition(tripAlias, params.length));
  }
};

const ensureTripAccess = async (client, req, tripId) => {
  if (isSuperAdmin(req)) return true;

  if (isAdmin(req)) {
    const result = await client.query(
      `SELECT 1
       FROM trips t
       WHERE t.id = $1
         AND ${tripAdminAccessCondition("t", 2)}
       LIMIT 1`,
      [tripId, getAdminOrgId(req)]
    );
    return result.rows.length > 0;
  } else {
    const result = await client.query(
      `SELECT 1
       FROM trips t
       WHERE t.id = $1
         AND ${tripAccessCondition("t", 2)}
       LIMIT 1`,
      [tripId, getCurrentClientId(req)]
    );
    return result.rows.length > 0;
  }
};

const getAssignedDriverId = async (client, req, vehicleId, driverName) => {
  if (!vehicleId || !driverName) return null;

  if (isSuperAdmin(req)) {
    const result = await client.query(
      `SELECT d.id
       FROM vehicles v
       JOIN associations a
         ON a.vehicle_id = v.id
        AND COALESCE(a.status, true) = true
       JOIN drivers d ON d.id = a.driver_id
       WHERE v.registration_no = $1
         AND d.driver_name = $2
       LIMIT 1`,
      [vehicleId, driverName]
    );
    return result.rows[0]?.id || null;
  } else if (isAdmin(req)) {
    const result = await client.query(
      `SELECT d.id
       FROM vehicles v
       JOIN associations a
         ON a.vehicle_id = v.id
        AND COALESCE(a.status, true) = true
       JOIN drivers d ON d.id = a.driver_id
       WHERE v.registration_no = $1
         AND d.driver_name = $2
         AND v.org_id = $3
         AND d.org_id = $3
       LIMIT 1`,
      [vehicleId, driverName, getAdminOrgId(req)]
    );
    return result.rows[0]?.id || null;
  } else {
    const result = await client.query(
      `SELECT d.id
       FROM vehicles v
       JOIN associations a
         ON a.vehicle_id = v.id
        AND COALESCE(a.status, true) = true
       JOIN drivers d ON d.id = a.driver_id
       WHERE v.registration_no = $1
         AND d.driver_name = $2
         AND v.client_id = $3
         AND a.client_id = $3
         AND d.client_id = $3
       LIMIT 1`,
      [vehicleId, driverName, getCurrentClientId(req)]
    );
    return result.rows[0]?.id || null;
  }
};

const addVehicleAccessFilter = (req, whereParts, params, vehicleAlias = "v") => {
  if (isSuperAdmin(req)) return;

  if (isAdmin(req)) {
    params.push(getAdminOrgId(req));
    whereParts.push(`${vehicleAlias}.org_id = $${params.length}`);
  } else {
    params.push(getCurrentClientId(req));
    whereParts.push(`${vehicleAlias}.client_id = $${params.length}`);
  }
};

// ─────────────────────────────────────────────
// ORS — fetch a single leg
// ─────────────────────────────────────────────

const fetchRouteLeg = async (startLat, startLng, endLat, endLng) => {
  const res = await axios.get(ORS_URL, {
    params: {
      api_key: ORS_KEY,
      start:   `${startLng},${startLat}`,
      end:     `${endLng},${endLat}`,
    },
    timeout: 8000,
  });

  const feature = res.data.features?.[0];
  if (!feature) return null;

  const coords  = feature.geometry.coordinates; // [lng, lat]
  const segment = feature.properties.segments[0];

  return {
    distanceM:  segment.distance,           // metres
    durationS:  segment.duration,           // seconds
    polyline:   coords.map(([lng, lat]) => ({ lat, lng })),
  };
};

// ─────────────────────────────────────────────
// ORS — full route (start → [stops] → end)
//   stops = [{ lat, lng, ... }]  ordered by stop_order
// ─────────────────────────────────────────────

const fetchRoute = async (startLat, startLng, endLat, endLng, stops = []) => {
  try {
    // Build waypoint list: start, ...stops, end
    const waypoints = [
      { lat: parseFloat(startLat), lng: parseFloat(startLng) },
      ...stops.map((s) => ({ lat: parseFloat(s.lat), lng: parseFloat(s.lng) })),
      { lat: parseFloat(endLat),   lng: parseFloat(endLng)   },
    ];

    let totalDistanceM = 0;
    let totalDurationS = 0;
    let fullPolyline   = [];

    for (let i = 0; i < waypoints.length - 1; i++) {
      const leg = await fetchRouteLeg(
        waypoints[i].lat,  waypoints[i].lng,
        waypoints[i + 1].lat, waypoints[i + 1].lng
      );
      if (!leg) return null;

      totalDistanceM += leg.distanceM;
      totalDurationS += leg.durationS;

      // Avoid duplicating the junction point between legs
      if (i === 0) {
        fullPolyline = fullPolyline.concat(leg.polyline);
      } else {
        fullPolyline = fullPolyline.concat(leg.polyline.slice(1));
      }
    }

    return {
      distance: (totalDistanceM / 1000).toFixed(2),
      duration: formatDuration(totalDurationS),
      polyline: fullPolyline,
    };
  } catch (err) {
    console.error("ORS routing error:", err.message);
    return null;
  }
};

// ─────────────────────────────────────────────
// STOPS — DB helpers
// ─────────────────────────────────────────────

/**
 * Validate and normalise the stops array sent from the client.
 * Each stop must have lat & lng; stop_order defaults to index+1.
 */
const normaliseStops = (stops) => {
  if (!Array.isArray(stops)) return [];
  return stops.map((s, i) => ({
    stop_order:        s.stop_order        ?? i + 1,
    stop_name:         s.stop_name         ?? `Stop ${i + 1}`,
    lat:               parseFloat(s.lat),
    lng:               parseFloat(s.lng),
    estimated_arrival: s.estimated_arrival ?? null,
  }));
};

/**
 * Replace all stops for a trip (delete + bulk insert).
 * Runs inside the caller's transaction or as a standalone operation.
 */
const replaceStops = async (client, tripId, stops) => {
  await client.query("DELETE FROM trip_stops WHERE trip_id = $1", [tripId]);

  if (!stops.length) return [];

  const values = [];
  const params = [];
  stops.forEach((s, i) => {
    const base = i * 5;
    params.push(
      `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`
    );
    values.push(tripId, s.stop_order, s.stop_name, s.lat, s.lng);

    // estimated_arrival is optional — append separately
    params[params.length - 1] = params[params.length - 1].replace(
      /\)$/,
      `, $${base + 6})`
    );
    values.push(s.estimated_arrival);
  });

  // Build a proper bulk insert without the hacky string replace above
  const insertRows = stops.map((s, i) => {
    const b = i * 6;
    return `($${b+1},$${b+2},$${b+3},$${b+4},$${b+5},$${b+6})`;
  });
  const insertValues = stops.flatMap((s) => [
    tripId,
    s.stop_order,
    s.stop_name,
    s.lat,
    s.lng,
    s.estimated_arrival,
  ]);

  const { rows } = await client.query(
    `INSERT INTO trip_stops
       (trip_id, stop_order, stop_name, lat, lng, estimated_arrival)
     VALUES ${insertRows.join(",")}
     RETURNING *`,
    insertValues
  );
  return rows;
};

/**
 * Fetch ordered stops for a trip.
 */
const getStopsForTrip = async (tripId) => {
  const { rows } = await pool.query(
    `SELECT id, trip_id, stop_order, stop_name, lat, lng, estimated_arrival, created_at
     FROM trip_stops WHERE trip_id = $1 ORDER BY stop_order`,
    [tripId]
  );
  return rows;
};

// ─────────────────────────────────────────────
// MIGRATION HINT  (run once in your DB)
// ─────────────────────────────────────────────
// CREATE TABLE IF NOT EXISTS trip_stops (
//   id                SERIAL PRIMARY KEY,
//   trip_id           TEXT        NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
//   stop_order        INTEGER     NOT NULL,
//   stop_name         TEXT        NOT NULL,
//   lat               NUMERIC(10,7) NOT NULL,
//   lng               NUMERIC(10,7) NOT NULL,
//   estimated_arrival TIMESTAMPTZ,
//   created_at        TIMESTAMPTZ DEFAULT NOW()
// );
// CREATE INDEX ON trip_stops(trip_id);
//
// Also add this index to support the deviation-check's per-vehicle lookup
// of open alerts (queried on every telemetry packet):
// CREATE INDEX IF NOT EXISTS idx_trip_alerts_open
//   ON trip_alerts (vehicle_id, alert_type, is_resolved);

// ─────────────────────────────────────────────
// DEVIATION — haversine only
// ─────────────────────────────────────────────

const SEVERITY = {
  WARNING:  { min: 1,   max: 300 },
  CRITICAL: { min: 300, max: 500 },
  SEVERE:   { min: 500, max: Infinity },
};

const getSeverity = (meters) => {
  for (const [level, { min, max }] of Object.entries(SEVERITY))
    if (meters >= min && meters < max) return level;
  return "WARNING";
};

const runDeviationCheck = async (vehicle_id, lat, lng, gps_accuracy, trip_status) => {
  if (isIdleTelemetryStatus(trip_status)) {
    // Nothing to reset in memory anymore — the `trip_alerts` table is the
    // source of truth, so an open alert simply stays open until the
    // vehicle is back on route (or someone resolves it manually).
    return null;
  }

  const { rows } = await pool.query(
    `SELECT r.kml_coordinates, t.custom_polyline, t.status
     FROM trips t
     LEFT JOIN routes r ON r.route_id = t.route_id
     WHERE t.vehicle_id = $1
     ORDER BY t.created_at DESC
     LIMIT 1`,
    [vehicle_id]
  );

  if (!rows.length) return null;

  let plannedCoords = rows[0].kml_coordinates || rows[0].custom_polyline;
  if (typeof plannedCoords === "string") {
    try {
      plannedCoords = JSON.parse(plannedCoords);
    } catch (e) {
      console.error("Failed to parse plannedCoords:", e.message);
      return null;
    }
  }

  console.log("PLANNED COORDS USED:", plannedCoords?.length, "points");
  console.log("VEHICLE POS:", { lat, lng });

  if (!plannedCoords || plannedCoords.length === 0) return null;

  if (!gpsBuffer[vehicle_id]) gpsBuffer[vehicle_id] = [];
  gpsBuffer[vehicle_id].push({
    lat: parseFloat(lat),
    lng: parseFloat(lng),
    ts:  Math.floor(Date.now() / 1000),
  });
  if (gpsBuffer[vehicle_id].length > GPS_BUFFER_SIZE)
    gpsBuffer[vehicle_id].shift();

  const rawLat  = parseFloat(lat);
  const rawLng  = parseFloat(lng);
  const minDist = Math.min(
    ...plannedCoords.map((p) => haversine(rawLat, rawLng, p.lat, p.lng))
  );

  console.log("📏 DEVIATION:", {
    minDist:   minDist.toFixed(1) + "m",
    threshold: DEVIATION_THRESHOLD_M + "m",
  });

  // DB is the source of truth for "is there an active deviation right now"
  // (replaces the old in-memory alertState Map, which got wiped on idle
  // transitions, restarts, and was per-process in multi-instance setups).
  const { rows: openAlerts } = await pool.query(
    `SELECT id, alerted_at
     FROM trip_alerts
     WHERE vehicle_id = $1
       AND alert_type = 'ROUTE_DEVIATION'
       AND is_resolved = false
     ORDER BY alerted_at DESC
     LIMIT 1`,
    [vehicle_id]
  );
  const openAlert = openAlerts[0] || null;

  const now = Date.now();

  // Back on route — resolve any open deviation alert(s) for this vehicle
  if (minDist <= DEVIATION_THRESHOLD_M) {
    if (openAlert) {
      await pool.query(
        `UPDATE trip_alerts
         SET is_resolved = true, resolved_at = NOW()
         WHERE vehicle_id = $1
           AND alert_type = 'ROUTE_DEVIATION'
           AND is_resolved = false`,
        [vehicle_id]
      );

      io?.emit(`vehicle:${vehicle_id}:deviation`, {
        vehicleId:          vehicle_id,
        event:              "ROUTE_RESTORED",
        distanceFromRouteM: minDist.toFixed(2),
        timestamp:          new Date().toISOString(),
      });
      console.log(`✅ [Deviation] ${vehicle_id} restored to route (${minDist.toFixed(1)}m)`);
    }
    return null;
  }

  // Still off-route — cooldown is anchored to the open alert's DB
  // timestamp (not an in-memory clock), so it survives restarts too.
  if (openAlert && now - new Date(openAlert.alerted_at).getTime() <= COOLDOWN_MS) {
    return {
      vehicleId:       vehicle_id,
      deviationMeters: minDist.toFixed(2),
      matchConfidence: 1,
      osrmMatchFailed: false,
      rawLat,
      rawLng,
      matchedLat:      rawLat,
      matchedLng:      rawLng,
      severity:        getSeverity(minDist),
      timestamp:       new Date().toISOString(),
    };
  }

  const severity    = getSeverity(minDist);
  const description = `Deviated ${minDist.toFixed(0)}m from planned route`;

  await pool.query(
    `INSERT INTO trip_alerts
       (vehicle_id, alert_type, lat, lng, description, alerted_at, is_resolved)
     VALUES ($1, 'ROUTE_DEVIATION', $2, $3, $4, NOW(), false)`,
    [vehicle_id, lat, lng, description]
  );

  const alertPayload = {
    vehicleId:       vehicle_id,
    event:           "ROUTE_DEVIATION",
    severity,
    deviationMeters: minDist.toFixed(2),
    matchConfidence: 1,
    osrmMatchFailed: false,
    rawLat,
    rawLng,
    matchedLat:      rawLat,
    matchedLng:      rawLng,
    description,
    timestamp:       new Date().toISOString(),
  };

  io?.emit(`vehicle:${vehicle_id}:deviation`, alertPayload);
  io?.emit("trip:alert", {
    vehicleId:       vehicle_id,
    alertType:       "ROUTE_DEVIATION",
    severity,
    deviationMeters: minDist.toFixed(2),
    lat, lng,
    timestamp:       new Date().toISOString(),
  });

  console.warn(`🚨 [Deviation] ${vehicle_id} | ${severity} | ${minDist.toFixed(1)}m off route`);
  return alertPayload;
};

// ─────────────────────────────────────────────
// GEOCODING
// ─────────────────────────────────────────────

exports.geocodePlace = async (req, res) => {
  const { q } = req.query;
  if (!q) return res.status(400).json({ message: "Search query is required" });
  try {
    const response = await axios.get(`${NOMINATIM_URL}/search`, {
      params: { q, format: "json", limit: 5, countrycodes: "in" },
      headers: { "User-Agent": "FleetManagementApp/1.0" },
    });
    const results = response.data.map((place) => ({
      displayName: place.display_name,
      lat:         parseFloat(place.lat),
      lng:         parseFloat(place.lon),
    }));
    res.json(results);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Geocoding failed" });
  }
};

// ─────────────────────────────────────────────
// ROUTE — single best route
// ─────────────────────────────────────────────

exports.getOSRMRoute = async (req, res) => {
  const { startLat, startLng, endLat, endLng, stopCount = 0 } = req.query;
  if (!startLat || !startLng || !endLat || !endLng)
    return res.status(400).json({ message: "startLat, startLng, endLat, endLng are required" });
  try {
    // Rebuild stops array from individual params
    const parsedStops = [];
    for (let i = 0; i < parseInt(stopCount); i++) {
      const lat = parseFloat(req.query[`stopLat_${i}`]);
      const lng = parseFloat(req.query[`stopLng_${i}`]);
      if (!isNaN(lat) && !isNaN(lng)) {
        parsedStops.push({ lat, lng });
      }
    }

    const result = await fetchRoute(startLat, startLng, endLat, endLng, parsedStops);
    if (!result) return res.status(400).json({ message: "No route found" });
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch route" });
  }
};

// ─────────────────────────────────────────────
// ROUTE — alternatives
// ─────────────────────────────────────────────

exports.getRouteAlternatives = async (req, res) => {
  const { startLat, startLng, endLat, endLng } = req.query;
  if (!startLat || !startLng || !endLat || !endLng)
    return res.status(400).json({ message: "startLat, startLng, endLat, endLng are required" });
  try {
    const route = await fetchRoute(startLat, startLng, endLat, endLng);
    if (!route) return res.status(400).json({ message: "No routes found" });
    res.json({
      totalRoutes: 1,
      start:  { lat: parseFloat(startLat), lng: parseFloat(startLng) },
      end:    { lat: parseFloat(endLat),   lng: parseFloat(endLng)   },
      routes: [{ routeIndex: 1, ...route }],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch routes" });
  }
};

// ─────────────────────────────────────────────
// SEARCH HELPERS
// ─────────────────────────────────────────────

exports.searchRoutes = async (req, res) => {
  const { q } = req.query;
  try {
    const result = await pool.query(
      `SELECT route_id, route_name, route_length_km,
              start_lat, start_lng, end_lat, end_lng, description
       FROM routes WHERE route_name ILIKE $1
       ORDER BY route_name LIMIT 10`,
      [`%${q || ""}%`]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.searchVehicles = async (req, res) => {
  const { q } = req.query;
  try {
    const params = [`%${q || ""}%`];
    const whereParts = ["v.registration_no ILIKE $1"];
    addVehicleAccessFilter(req, whereParts, params, "v");

    const result = await pool.query(
      `SELECT id, registration_no, vehicle_make, vehicle_model
       FROM vehicles v
       WHERE ${whereParts.join(" AND ")}
       ORDER BY registration_no LIMIT 10`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getTripVehicleOptions = async (req, res) => {
  const role = String(req.currentUser?.role || "").toLowerCase();
  const clientId = getCurrentClientId(req);

  if (role !== "admin" && role !== "superadmin" && !clientId) {
    return res.status(401).json({ message: "Missing x-client-id or x-role header" });
  }

  try {
    let result;
    if (role === "superadmin") {
      result = await pool.query(
        `SELECT
           v.id,
           v.registration_no,
           v.vehicle_make,
           v.vehicle_model,
           a.driver_id,
           d.driver_name
         FROM vehicles v
         JOIN admin_associations aa ON aa.vehicle_id = v.id
         JOIN associations a
           ON a.vehicle_id = v.id
          AND COALESCE(a.status, true) = true
         JOIN drivers d ON d.id = a.driver_id
         ORDER BY v.registration_no`
      );
    } else if (role === "admin") {
      result = await pool.query(
        `SELECT
           v.id,
           v.registration_no,
           v.vehicle_make,
           v.vehicle_model,
           a.driver_id,
           d.driver_name
         FROM vehicles v
         JOIN admin_associations aa ON aa.vehicle_id = v.id
         JOIN associations a
           ON a.vehicle_id = v.id
          AND COALESCE(a.status, true) = true
         JOIN drivers d ON d.id = a.driver_id
         WHERE v.org_id = $1
         ORDER BY v.registration_no`,
        [req.currentUser.org_id]
      );
    } else {
      result = await pool.query(
        `SELECT
           v.id,
           v.registration_no,
           v.vehicle_make,
           v.vehicle_model,
           a.driver_id,
           d.driver_name
         FROM vehicles v
         JOIN admin_associations aa ON aa.vehicle_id = v.id
         JOIN associations a
           ON a.vehicle_id = v.id
          AND COALESCE(a.status, true) = true
          AND a.client_id = $1
         JOIN drivers d ON d.id = a.driver_id
         WHERE v.client_id = $1
         ORDER BY v.registration_no`,
        [clientId]
      );
    }
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.searchDrivers = async (req, res) => {
  const { vehicleId, q } = req.query;
  try {
    let query, params;
    if (vehicleId) {
      if (isSuperAdmin(req)) {
        params = [vehicleId];
        query = `
          SELECT DISTINCT d.id, d.driver_name, d.license_no, d.phone_number
          FROM drivers d
          JOIN associations a ON a.driver_id = d.id
          JOIN vehicles v ON v.id = a.vehicle_id
          WHERE v.registration_no = $1
            AND d.status = true AND a.status = true
          ORDER BY d.driver_name`;
      } else if (isAdmin(req)) {
        params = [vehicleId, getAdminOrgId(req)];
        query = `
          SELECT DISTINCT d.id, d.driver_name, d.license_no, d.phone_number
          FROM drivers d
          JOIN associations a ON a.driver_id = d.id
          JOIN vehicles v ON v.id = a.vehicle_id
          WHERE v.registration_no = $1
            AND d.status = true AND a.status = true
            AND v.org_id = $2 AND d.org_id = $2
          ORDER BY d.driver_name`;
      } else {
        params = [vehicleId, getCurrentClientId(req)];
        query = `
          SELECT DISTINCT d.id, d.driver_name, d.license_no, d.phone_number
          FROM drivers d
          JOIN associations a ON a.driver_id = d.id
          JOIN vehicles v ON v.id = a.vehicle_id
          WHERE v.registration_no = $1
            AND d.status = true AND a.status = true
            AND v.client_id = $2 AND a.client_id = $2 AND d.client_id = $2
          ORDER BY d.driver_name`;
      }
    } else {
      if (isSuperAdmin(req)) {
        params = [`%${q || ""}%`];
        query = `
          SELECT id, driver_name, license_no, phone_number
          FROM drivers
          WHERE driver_name ILIKE $1
            AND status = true
          ORDER BY driver_name LIMIT 10`;
      } else if (isAdmin(req)) {
        params = [`%${q || ""}%`, getAdminOrgId(req)];
        query = `
          SELECT id, driver_name, license_no, phone_number
          FROM drivers
          WHERE driver_name ILIKE $1
            AND status = true
            AND org_id = $2
          ORDER BY driver_name LIMIT 10`;
      } else {
        params = [`%${q || ""}%`, getCurrentClientId(req)];
        query = `
          SELECT id, driver_name, license_no, phone_number
          FROM drivers
          WHERE driver_name ILIKE $1
            AND status = true
            AND client_id = $2
          ORDER BY driver_name LIMIT 10`;
      }
    }
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

// ─────────────────────────────────────────────
// GEOCODE BY NAME (internal)
// ─────────────────────────────────────────────

const geocodeByName = async (placeName) => {
  const res = await axios.get(`${NOMINATIM_URL}/search`, {
    params: { q: placeName, format: "json", limit: 1, countrycodes: "in" },
    headers: { "User-Agent": "FleetManagementApp/1.0" },
  });
  if (!res.data.length) return null;
  return { lat: res.data[0].lat, lng: res.data[0].lon };
};

// ─────────────────────────────────────────────
// TRIP CRUD
// ─────────────────────────────────────────────

exports.createTrip = async (req, res) => {
  const {
    tripName, vehicleId, driverName, routeId,
    startDate, endDate, duration, distanceKm,
    customStartPlace, customEndPlace,
    customStartLat, customStartLng,
    customEndLat, customEndLng,
    stops, // ← NEW: array of stop objects
  } = req.body;

  if (!tripName || !startDate || !endDate)
    return res.status(400).json({ message: "tripName, startDate and endDate are required" });
  if (new Date(startDate) >= new Date(endDate))
    return res.status(400).json({ message: "End date must be after start date" });

  await ensureTripCoordinateSchema();

  const normStops = normaliseStops(stops);
  let savedStartLat = toNullableCoordinate(customStartLat);
  let savedStartLng = toNullableCoordinate(customStartLng);
  let savedEndLat = toNullableCoordinate(customEndLat);
  let savedEndLng = toNullableCoordinate(customEndLng);
  let savedStartPlace = normalizePlace(customStartPlace, savedStartLat, savedStartLng);
  let savedEndPlace = normalizePlace(customEndPlace, savedEndLat, savedEndLng);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const tripId = await generateTripId();

    let finalDistance  = distanceKm;
    let finalDuration  = duration;
    let finalPolyline  = null;
    let finalRouteName = null;
    let dbRouteId      = routeId !== "OTHERS" ? routeId || null : null;

    if (routeId === "OTHERS") {
      let sLat = savedStartLat, sLng = savedStartLng;
      let eLat = savedEndLat,   eLng = savedEndLng;

      if (customStartPlace && (!sLat || !sLng)) {
        const geo = await geocodeByName(customStartPlace);
        if (!geo) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: `Could not geocode: ${customStartPlace}` });
        }
        sLat = geo.lat; sLng = geo.lng;
      }
      if (customEndPlace && (!eLat || !eLng)) {
        const geo = await geocodeByName(customEndPlace);
        if (!geo) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: `Could not geocode: ${customEndPlace}` });
        }
        eLat = geo.lat; eLng = geo.lng;
      }
      if (!sLat || !sLng || !eLat || !eLng) {
        await client.query("ROLLBACK");
        return res.status(400).json({ message: "Provide place names or lat/lng for custom route (OTHERS)" });
      }

      savedStartLat = toNullableCoordinate(sLat);
      savedStartLng = toNullableCoordinate(sLng);
      savedEndLat = toNullableCoordinate(eLat);
      savedEndLng = toNullableCoordinate(eLng);
      savedStartPlace = normalizePlace(customStartPlace, savedStartLat, savedStartLng);
      savedEndPlace = normalizePlace(customEndPlace, savedEndLat, savedEndLng);

      // Route through stops if any
      const route = await fetchRoute(sLat, sLng, eLat, eLng, normStops);
      if (route) {
        finalDistance = route.distance;
        finalDuration = route.duration;
        finalPolyline = route.polyline;
      }

      finalRouteName = customStartPlace && customEndPlace
        ? `${customStartPlace} → ${customEndPlace}` : "Custom Route";

    } else if (routeId) {
      const routeResult = await client.query(
        "SELECT route_length_km, estimated_duration FROM routes WHERE route_id = $1",
        [routeId]
      );
      if (routeResult.rows.length > 0) {
        finalDistance = routeResult.rows[0].route_length_km;
        finalDuration = routeResult.rows[0].estimated_duration || null;
      }
    }

    const driverIdFromDb = await getAssignedDriverId(client, req, vehicleId, driverName);
    if (!driverIdFromDb) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        message: "Selected vehicle and driver are not assigned to this user",
      });
    }

        const result = await client.query(
      `INSERT INTO trips
         (trip_id, trip_name, vehicle_id, driver_name, driver_id,
          route_id, start_date, end_date, duration, distance_km,
          custom_polyline, start_place, end_place,
          start_lat, start_lng, end_lat, end_lng, status,
          created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18, NOW(), NOW())
       RETURNING *`,
      [
        tripId, tripName, vehicleId || null, driverName || null, driverIdFromDb,
        dbRouteId, startDate, endDate,
        finalDuration || null, finalDistance || null,
        finalPolyline ? JSON.stringify(finalPolyline) : null,
        savedStartPlace,
        savedEndPlace,
        savedStartLat,
        savedStartLng,
        savedEndLat,
        savedEndLng,
        'Not Started'
      ]
    );

    const trip = result.rows[0];

    // Insert stops
    const savedStops = normStops.length
      ? await replaceStops(client, tripId, normStops)
      : [];

    await client.query("COMMIT");

    res.status(201).json({
      message: "Trip created successfully",
      trip: { ...trip, stops: savedStops },
      ...(finalRouteName && { routeName: finalRouteName }),
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    if (err.code === "23505")
      return res.status(400).json({ message: "Trip name already exists" });
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
};

exports.getTrips = async (req, res) => {
  const { status } = req.query;
  const validStatuses = ["Not Started", "In Progress", "Completed", "Cancelled", "Delayed"];
  try {
    await ensureTripCoordinateSchema();

    let query = `
      SELECT t.id, t.trip_id, t.trip_name,
             t.vehicle_id, t.driver_name,
             t.route_id, r.route_name, r.route_length_km,
             t.start_date, t.end_date,
             t.duration, t.distance_km, t.custom_polyline,
             t.start_place, t.end_place,
             t.start_lat, t.start_lng, t.end_lat, t.end_lng,
             t.status, t.created_at, t.updated_at
      FROM trips t
      LEFT JOIN routes r ON r.route_id = t.route_id`;
    const params = [];
    const whereParts = [];
    if (status && validStatuses.includes(status)) {
      params.push(status);
      whereParts.push(`t.status = $${params.length}`);
    }
    addTripAccessFilter(req, whereParts, params, "t");
    if (whereParts.length) query += ` WHERE ${whereParts.join(" AND ")}`;
    query += ` ORDER BY t.created_at DESC`;

    const result = await pool.query(query, params);
    const trips  = result.rows;

    // Attach stops to each trip (single batch query for efficiency)
    if (trips.length) {
      const tripIds    = trips.map((t) => t.trip_id);
      const stopsResult = await pool.query(
        `SELECT * FROM trip_stops WHERE trip_id = ANY($1) ORDER BY trip_id, stop_order`,
        [tripIds]
      );
      const stopsByTrip = {};
      stopsResult.rows.forEach((s) => {
        if (!stopsByTrip[s.trip_id]) stopsByTrip[s.trip_id] = [];
        stopsByTrip[s.trip_id].push(s);
      });
      trips.forEach((t) => { t.stops = stopsByTrip[t.trip_id] || []; });
    }

    res.json(trips);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getTripCount = async (req, res) => {
  try {
    const params = [];
    const whereParts = [];
    addTripAccessFilter(req, whereParts, params, "t");
    const whereSql = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

    const result = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'Not Started') AS not_started,
        COUNT(*) FILTER (WHERE status = 'In Progress') AS in_progress,
        COUNT(*) FILTER (WHERE status = 'Completed')   AS completed,
        COUNT(*) FILTER (WHERE status = 'Cancelled')   AS cancelled,
        COUNT(*) FILTER (WHERE status = 'Delayed')     AS delayed,
        COUNT(*)                                        AS total
      FROM trips t
      ${whereSql}`,
      params
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch trip count" });
  }
};

exports.getTripById = async (req, res) => {
  const id = parseNumericId(req.params.id);
  if (!id) return res.status(400).json({ message: "Trip id must be a positive integer" });

  try {
    await ensureTripCoordinateSchema();

    let query = `
      SELECT t.id, t.trip_id, t.trip_name,
             t.vehicle_id, t.driver_name,
             t.route_id, r.route_name, r.route_length_km, r.kml_file_name,
             t.start_date, t.end_date,
             t.duration, t.distance_km, t.custom_polyline,
             t.start_place, t.end_place,
             t.start_lat, t.start_lng, t.end_lat, t.end_lng,
             t.status, t.created_at, t.updated_at
      FROM trips t
      LEFT JOIN routes r ON r.route_id = t.route_id
      WHERE t.id = $1`;

    const queryParams = [id];
    if (isSuperAdmin(req)) {
      // No extra filter
    } else if (isAdmin(req)) {
      queryParams.push(getAdminOrgId(req));
      query += ` AND ${tripAdminAccessCondition("t", 2)}`;
    } else {
      queryParams.push(getCurrentClientId(req));
      query += ` AND ${tripAccessCondition("t", 2)}`;
    }

    const result = await pool.query(query, queryParams);
    if (result.rows.length === 0)
      return res.status(404).json({ message: "Trip not found" });

    const trip  = result.rows[0];
    trip.stops  = await getStopsForTrip(trip.trip_id);

    res.json(trip);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.updateTrip = async (req, res) => {
  const id = parseNumericId(req.params.id);
  if (!id) return res.status(400).json({ message: "Trip id must be a positive integer" });

  const {
    tripName, vehicleId, driverName, routeId,
    startDate, endDate, duration, distanceKm, status,
    customStartPlace, customEndPlace,
    customStartLat, customStartLng,
    customEndLat, customEndLng,
    stops, // ← NEW
  } = req.body;

  if (!startDate || !endDate)
    return res.status(400).json({ message: "startDate and endDate are required" });
  if (new Date(startDate) >= new Date(endDate))
    return res.status(400).json({ message: "End date must be after start date" });

  const validStatuses = ["Not Started", "In Progress", "Completed", "Cancelled", "Delayed"];
  if (status && !validStatuses.includes(status))
    return res.status(400).json({ message: "Invalid trip status" });

  await ensureTripCoordinateSchema();

  const normStops = normaliseStops(stops);
  let savedStartLat = toNullableCoordinate(customStartLat);
  let savedStartLng = toNullableCoordinate(customStartLng);
  let savedEndLat = toNullableCoordinate(customEndLat);
  let savedEndLng = toNullableCoordinate(customEndLng);
  let savedStartPlace = normalizePlace(customStartPlace, savedStartLat, savedStartLng);
  let savedEndPlace = normalizePlace(customEndPlace, savedEndLat, savedEndLng);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const canAccessTrip = await ensureTripAccess(client, req, id);
    if (!canAccessTrip) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Trip not found" });
    }

    let finalDistance = distanceKm;
    let finalDuration = duration;
    let finalPolyline = null;
    let dbRouteId     = routeId !== "OTHERS" ? routeId || null : null;

    if (routeId === "OTHERS") {
      let sLat = savedStartLat, sLng = savedStartLng;
      let eLat = savedEndLat,   eLng = savedEndLng;

      if (customStartPlace && (!sLat || !sLng)) {
        const geo = await geocodeByName(customStartPlace);
        if (!geo) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: `Could not geocode: ${customStartPlace}` });
        }
        sLat = geo.lat; sLng = geo.lng;
      }
      if (customEndPlace && (!eLat || !eLng)) {
        const geo = await geocodeByName(customEndPlace);
        if (!geo) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: `Could not geocode: ${customEndPlace}` });
        }
        eLat = geo.lat; eLng = geo.lng;
      }
      if (!sLat || !sLng || !eLat || !eLng) {
        await client.query("ROLLBACK");
        return res.status(400).json({ message: "Provide place names or lat/lng for custom route" });
      }

      savedStartLat = toNullableCoordinate(sLat);
      savedStartLng = toNullableCoordinate(sLng);
      savedEndLat = toNullableCoordinate(eLat);
      savedEndLng = toNullableCoordinate(eLng);
      savedStartPlace = normalizePlace(customStartPlace, savedStartLat, savedStartLng);
      savedEndPlace = normalizePlace(customEndPlace, savedEndLat, savedEndLng);

      // Route through stops if any
      const route = await fetchRoute(sLat, sLng, eLat, eLng, normStops);
      if (route) {
        finalDistance = route.distance;
        finalDuration = route.duration;
        finalPolyline = route.polyline;
      }

    } else if (routeId) {
      const routeResult = await client.query(
        "SELECT route_length_km, estimated_duration FROM routes WHERE route_id = $1",
        [routeId]
      );
      if (routeResult.rows.length > 0) {
        finalDistance = routeResult.rows[0].route_length_km;
        finalDuration = routeResult.rows[0].estimated_duration || null;
      }
    }

    const driverIdFromDb = await getAssignedDriverId(client, req, vehicleId, driverName);
    if (!driverIdFromDb) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        message: "Selected vehicle and driver are not assigned to this user",
      });
    }

    const result = await client.query(
      `UPDATE trips
       SET trip_name=$1, vehicle_id=$2, driver_name=$3, driver_id=$4,
           route_id=$5, start_date=$6, end_date=$7,
           duration=$8, distance_km=$9, status=$10,
           custom_polyline=$11, start_place=$12, end_place=$13,
           start_lat=$14, start_lng=$15, end_lat=$16, end_lng=$17,
           updated_at=NOW()
       WHERE id=$18 RETURNING *`,
      [
        tripName, vehicleId || null, driverName || null, driverIdFromDb,
        dbRouteId, startDate, endDate,
        finalDuration || null, finalDistance || null,
        status || "Not Started",
        finalPolyline ? JSON.stringify(finalPolyline) : null,
        savedStartPlace,
        savedEndPlace,
        savedStartLat,
        savedStartLng,
        savedEndLat,
        savedEndLng,
        id,
      ]
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Trip not found" });
    }

    const trip = result.rows[0];

    // Replace stops (if `stops` key was present in body — even empty array clears them)
    let savedStops = trip.stops || [];
    if (Array.isArray(stops)) {
      savedStops = await replaceStops(client, trip.trip_id, normStops);
    } else {
      savedStops = await getStopsForTrip(trip.trip_id); // keep existing
    }

    await client.query("COMMIT");

    res.json({ message: "Trip updated successfully", trip: { ...trip, stops: savedStops } });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
};
// DIVYA
exports.updateTripStatus = async (req, res) => {
  const id = parseNumericId(req.params.id);
  if (!id) return res.status(400).json({ message: "Trip id must be a positive integer" });

  const { status, cancellationReason } = req.body;
  const validStatuses = ["Not Started", "In Progress", "Completed", "Cancelled", "Delayed"];
  if (!validStatuses.includes(status))
    return res.status(400).json({ message: "Invalid status" });
  if (status === "Cancelled" && !String(cancellationReason || "").trim())
    return res.status(400).json({ message: "Cancellation reason is required" });
  try {
    const canAccessTrip = await ensureTripAccess(pool, req, id);
    if (!canAccessTrip) {
      return res.status(404).json({ message: "Trip not found" });
    }

    const hasCancellationReasonColumn = await pool.query(
      `SELECT 1
       FROM information_schema.columns
       WHERE table_name = 'trips' AND column_name = 'cancellation_reason'
       LIMIT 1`
    );
    const canSaveReason = status === "Cancelled" && hasCancellationReasonColumn.rows.length > 0;
    const result = canSaveReason
      ? await pool.query(
          `UPDATE trips SET status=$1, cancellation_reason=$2, updated_at=NOW() WHERE id=$3 RETURNING *`,
          [status, String(cancellationReason).trim(), id]
        )
      : await pool.query(
          `UPDATE trips SET status=$1, updated_at=NOW() WHERE id=$2 RETURNING *`,
          [status, id]
        );
    if (result.rows.length === 0)
      return res.status(404).json({ message: "Trip not found" });
    res.json({ message: "Trip status updated", trip: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.deleteTrip = async (req, res) => {
  const id = parseNumericId(req.params.id);
  if (!id) return res.status(400).json({ message: "Trip id must be a positive integer" });

  try {
    const canAccessTrip = await ensureTripAccess(pool, req, id);
    if (!canAccessTrip) {
      return res.status(404).json({ message: "Trip not found" });
    }

    // trip_stops cascade-deletes via FK
    const result = await pool.query(
      "DELETE FROM trips WHERE id=$1 RETURNING id, trip_id, trip_name", [id]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ message: "Trip not found" });
    res.json({ message: "Trip deleted successfully", trip: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

// ─────────────────────────────────────────────
// STOPS ENDPOINTS  (mount in your router)
// ─────────────────────────────────────────────

/**
 * GET /trips/:id/stops
 * Returns ordered stops for a trip (looked up by numeric id).
 */
exports.getTripStops = async (req, res) => {
  const id = parseNumericId(req.params.id);
  if (!id) return res.status(400).json({ message: "Trip id must be a positive integer" });

  try {
    let query = `
      SELECT trip_id
      FROM trips t
      WHERE t.id = $1`;
    const queryParams = [id];

    if (isSuperAdmin(req)) {
      // No extra filter
    } else if (isAdmin(req)) {
      queryParams.push(getAdminOrgId(req));
      query += ` AND ${tripAdminAccessCondition("t", 2)}`;
    } else {
      queryParams.push(getCurrentClientId(req));
      query += ` AND ${tripAccessCondition("t", 2)}`;
    }

    const tripResult = await pool.query(query, queryParams);
    if (!tripResult.rows.length)
      return res.status(404).json({ message: "Trip not found" });

    const stops = await getStopsForTrip(tripResult.rows[0].trip_id);
    res.json(stops);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

/**
 * PUT /trips/:id/stops
 * Fully replaces the stop list for a trip and re-routes if coordinates are available.
 *
 * Body: { stops: [{ stop_name, lat, lng, estimated_arrival?, stop_order? }] }
 */
exports.replaceTripStops = async (req, res) => {
  const id = parseNumericId(req.params.id);
  if (!id) return res.status(400).json({ message: "Trip id must be a positive integer" });

  const { stops } = req.body;

  if (!Array.isArray(stops))
    return res.status(400).json({ message: "stops must be an array" });

  const normStops = normaliseStops(stops);

  await ensureTripCoordinateSchema();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Fetch trip to get polyline endpoints
    let query = `
      SELECT t.trip_id, t.start_place, t.end_place,
             t.custom_polyline,
             COALESCE(t.start_lat, r.start_lat) AS start_lat,
             COALESCE(t.start_lng, r.start_lng) AS start_lng,
             COALESCE(t.end_lat, r.end_lat) AS end_lat,
             COALESCE(t.end_lng, r.end_lng) AS end_lng
      FROM trips t
      LEFT JOIN routes r ON r.route_id = t.route_id
      WHERE t.id = $1`;
    const queryParams = [id];

    if (isSuperAdmin(req)) {
      // No extra filter
    } else if (isAdmin(req)) {
      queryParams.push(getAdminOrgId(req));
      query += ` AND ${tripAdminAccessCondition("t", 2)}`;
    } else {
      queryParams.push(getCurrentClientId(req));
      query += ` AND ${tripAccessCondition("t", 2)}`;
    }

    const tripResult = await client.query(query, queryParams);
    if (!tripResult.rows.length) {
      await client.query("ROLLBACK");
      return res.status(404).json({ message: "Trip not found" });
    }

    const trip = tripResult.rows[0];
    const savedStops = await replaceStops(client, trip.trip_id, normStops);

    // Re-route if we know start/end coords
    let routeUpdate = null;
    const sLat = trip.start_lat;
    const sLng = trip.start_lng;
    const eLat = trip.end_lat;
    const eLng = trip.end_lng;

    if (sLat && sLng && eLat && eLng) {
      const route = await fetchRoute(sLat, sLng, eLat, eLng, normStops);
      if (route) {
        await client.query(
          `UPDATE trips SET custom_polyline=$1, distance_km=$2, duration=$3, updated_at=NOW()
           WHERE id=$4`,
          [JSON.stringify(route.polyline), route.distance, route.duration, id]
        );
        routeUpdate = { distance: route.distance, duration: route.duration };
      }
    }

    await client.query("COMMIT");
    res.json({
      message: "Stops updated successfully",
      stops:   savedStops,
      ...(routeUpdate && { routeUpdate }),
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
};

exports.runDeviationCheck = runDeviationCheck;

// ─────────────────────────────────────────────
// LIVE TRACKING — ThingsBoard webhook
// ─────────────────────────────────────────────

const processTelemetryData = async (telemetry, io) => {
  const {
    vehicle_id, driver_name, lat, lng, speed,
    trip_status: rawStatus, engine_rpm, overspeed,
    gps_accuracy, device_name, device_id, association_id,
    altitude, blacklisted, face_recognition_distance,
    drowsiness_status, drowsiness_score,
    ear_value, eyes_closed_counter,
    head_tilt_horizontal, head_tilt_vertical,
    smoking_status, smoking_confidence, smoking_frame_count,
    mobile_usage, phone_frame_count,
    distraction_status, distraction_frame_count,
    seatbelt_status, seatbelt_frame_count,
    pt_value, last_pressure,
    battery_percentage, battery_status,
    camera_front, camera_rear,
    safety_score, total_alerts
  } = telemetry;

  const trip_status = String(rawStatus || "").trim().toLowerCase();

  // 1. Insert tracking data
  await pool.query(
    `INSERT INTO vehicle_tracking
       (vehicle_id, driver_name, lat, lng, speed,
        trip_status, engine_rpm, overspeed)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [vehicle_id, driver_name, lat, lng, speed, rawStatus, engine_rpm, overspeed]
  );

  // 2. Trip state transitions (case-insensitive)
  if (trip_status === "moving") {
    // a. Not Started -> In Progress (stamp start_date if not already set)
    await pool.query(
      `UPDATE trips
       SET status = 'In Progress', start_date = COALESCE(start_date, NOW()), updated_at = NOW()
       WHERE id = (
         SELECT id FROM trips
         WHERE vehicle_id = $1 AND status = 'Not Started'
         ORDER BY created_at DESC LIMIT 1
       )`,
      [vehicle_id]
    );

    // b. In Progress -> Delayed (mid-trip check if duration is exceeded)
    await pool.query(
      `UPDATE trips
       SET status = 'Delayed', updated_at = NOW()
       WHERE id = (
         SELECT id FROM trips
         WHERE vehicle_id = $1
           AND status = 'In Progress'
           AND duration IS NOT NULL
           AND COALESCE(start_date, created_at) + (duration::interval) < NOW()
         ORDER BY created_at DESC LIMIT 1
       )`,
      [vehicle_id]
    );
  } else if (trip_status === "parked") {
    // In Progress / Delayed -> Completed / Delayed (at the end of the trip)
    await pool.query(
      `UPDATE trips
       SET status = CASE
             WHEN duration IS NOT NULL
                  AND COALESCE(start_date, created_at) + (duration::interval) < NOW()
             THEN 'Delayed' ELSE 'Completed'
           END,
           updated_at = NOW()
       WHERE id = (
         SELECT id FROM trips
         WHERE vehicle_id = $1 AND status IN ('In Progress', 'Delayed')
         ORDER BY created_at DESC LIMIT 1
       )`,
      [vehicle_id]
    );
  }

  // 3. Deviation check
  const deviationAlert = await runDeviationCheck(vehicle_id, lat, lng, gps_accuracy, rawStatus);

  // 4. Socket broadcast
  if (io) {
    io.emit(`vehicle:${vehicle_id}`, {
      vehicleId:               vehicle_id,
      deviceName:              device_name,
      deviceId:                device_id,
      driverName:              driver_name,
      associationId:           association_id,
      lat:                     parseFloat(lat),
      lng:                     parseFloat(lng),
      speed:                   parseFloat(speed) || 0,
      gpsAccuracy:             gps_accuracy,
      altitude,
      blacklisted,
      faceRecognitionDistance: face_recognition_distance,
      drowsinessStatus:        drowsiness_status,
      drowsinessScore:         drowsiness_score,
      earValue:                ear_value,
      eyesClosedCounter:       eyes_closed_counter,
      headTiltHorizontal:      head_tilt_horizontal,
      headTiltVertical:        head_tilt_vertical,
      smokingStatus:           smoking_status,
      smokingConfidence:       smoking_confidence,
      smokingFrameCount:       smoking_frame_count,
      mobileUsage:             mobile_usage,
      phoneFrameCount:         phone_frame_count,
      distractionStatus:       distraction_status,
      distractionFrameCount:   distraction_frame_count,
      seatbeltStatus:          seatbelt_status,
      seatbeltFrameCount:      seatbelt_frame_count,
      ptValue:                 pt_value,
      lastPressure:            last_pressure,
      batteryPercentage:       battery_percentage,
      batteryStatus:           battery_status,
      cameraFront:             camera_front,
      cameraRear:              camera_rear,
      safetyScore:             safety_score,
      totalAlerts:             total_alerts,
      tripStatus:              rawStatus,
      engineRpm:               engine_rpm,
      overspeed,
      timestamp:               new Date().toISOString(),
      deviation:               deviationAlert,
    });
  }

  return deviationAlert;
};

exports.processTelemetryData = processTelemetryData;

exports.receiveTelemetry = async (req, res) => {
  try {
    console.log("📡 Webhook Telemetry received:", req.body);
    const { vehicle_id, lat, lng } = req.body;

    if (!vehicle_id || !lat || !lng)
      return res.status(400).json({ message: "vehicle_id, lat, lng required" });

    const deviationAlert = await processTelemetryData(req.body, io);
    res.status(200).json({ message: "Telemetry processed", deviationAlert });
  } catch (err) {
    console.error("❌ Webhook Telemetry error:", err.message);
    res.status(500).json({ error: err.message });
  }
};

// ─────────────────────────────────────────────
// VEHICLE LOCATION QUERIES
// ─────────────────────────────────────────────

exports.getVehicleLocation = async (req, res) => {
  const { vehicleId } = req.params;
  try {
    const params = [vehicleId];
    const accessSql = isAdminRequest(req)
      ? ""
      : `AND EXISTS (
           SELECT 1
           FROM vehicles v
           WHERE v.registration_no = vehicle_tracking.vehicle_id
             AND v.client_id = $2
         )`;
    if (!isAdminRequest(req)) params.push(getCurrentClientId(req));

    const result = await pool.query(
      `SELECT * FROM vehicle_tracking
       WHERE vehicle_id = $1
       ${accessSql}
       ORDER BY created_at DESC LIMIT 1`,
      params
    );
    if (result.rows.length === 0)
      return res.status(404).json({ message: "No tracking data found" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getVehicleHistory = async (req, res) => {
  const { vehicleId } = req.params;
  const { limit } = req.query;
  try {
    const rowLimit = parseInt(limit, 10) || 100;
    const params = isAdminRequest(req)
      ? [vehicleId, rowLimit]
      : [vehicleId, rowLimit, getCurrentClientId(req)];
    const accessSql = isAdminRequest(req)
      ? ""
      : `AND EXISTS (
           SELECT 1
           FROM vehicles v
           WHERE v.registration_no = vehicle_tracking.vehicle_id
             AND v.client_id = $3
         )`;

    const result = await pool.query(
      `SELECT * FROM vehicle_tracking
       WHERE vehicle_id = $1
       ${accessSql}
       ORDER BY created_at DESC LIMIT $2`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getAllVehiclesLocation = async (req, res) => {
  try {
    const params = [];
    const whereSql = isAdminRequest(req)
      ? ""
      : "WHERE v.client_id = $1";
    if (!isAdminRequest(req)) params.push(getCurrentClientId(req));

    const result = await pool.query(
      `SELECT DISTINCT ON (vt.vehicle_id)
         vt.vehicle_id, vt.driver_name, vt.lat, vt.lng,
         vt.speed, vt.trip_status, vt.created_at
       FROM vehicle_tracking
       vt
       JOIN vehicles v ON v.registration_no = vt.vehicle_id
       ${whereSql}
       ORDER BY vt.vehicle_id, vt.created_at DESC`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

const buildAlertScope = (currentUser, params, alertAlias = "ta") => {
  const role = String(currentUser?.role || "").toLowerCase();
  const clientId = currentUser?.client_id;

  if (!clientId || role === "admin") {
    return { join: "", where: "" };
  }

  params.push(clientId);
  return {
    join: "",
    where: `EXISTS (
      SELECT 1
      FROM associations alert_scope_association
      JOIN vehicles alert_scope_vehicle ON alert_scope_vehicle.id = alert_scope_association.vehicle_id
      JOIN drivers alert_scope_driver ON alert_scope_driver.id = alert_scope_association.driver_id
      WHERE alert_scope_vehicle.registration_no = ${alertAlias}.vehicle_id
        AND alert_scope_vehicle.client_id = $${params.length}
        AND alert_scope_association.client_id = $${params.length}
        AND alert_scope_driver.client_id = $${params.length}
        AND COALESCE(alert_scope_association.status, true) = true
        AND (
          ${alertAlias}.driver_name IS NULL
          OR alert_scope_driver.driver_name = ${alertAlias}.driver_name
        )
    )`,
  };
};

exports.getAlerts = async (req, res) => {
  const { resolved, limit = 50, offset = 0 } = req.query;
  try {
    const params = [];
    const scope = buildAlertScope(req.currentUser, params);
    const whereParts = [];

    if (scope.where) whereParts.push(scope.where);
    if (resolved !== undefined) {
      params.push(resolved === "true");
      whereParts.push(`ta.is_resolved = $${params.length}`);
    }

    const whereSql = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
    let query = `
      SELECT ta.id, ta.vehicle_id, ta.alert_type,
             ta.exit_lat, ta.exit_lng,
             ta.lat, ta.lng,
             ta.description, ta.geofence_name, ta.driver_name,
             ta.alerted_at, ta.is_resolved
      FROM trip_alerts ta
      ${scope.join}
      ${whereSql}`;
    query += ` ORDER BY alerted_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(parseInt(limit), parseInt(offset));

    const countParams = [];
    const countScope = buildAlertScope(req.currentUser, countParams);
    const countWhereParts = [];
    if (countScope.where) countWhereParts.push(countScope.where);
    if (resolved !== undefined) {
      countParams.push(resolved === "true");
      countWhereParts.push(`ta.is_resolved = $${countParams.length}`);
    }
    const countWhereSql = countWhereParts.length ? `WHERE ${countWhereParts.join(" AND ")}` : "";

    const [alertsResult, countResult] = await Promise.all([
      pool.query(query, params),
      pool.query(
        `SELECT COUNT(*)
         FROM trip_alerts ta
         ${countScope.join}
         ${countWhereSql}`,
        countParams
      ),
    ]);

    res.json({
      alerts: alertsResult.rows,
      total:  parseInt(countResult.rows[0].count),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.getAlertsCount = async (req, res) => {
  try {
    const params = [];
    const scope = buildAlertScope(req.currentUser, params);
    const whereParts = ["ta.is_resolved = false"];
    if (scope.where) whereParts.push(scope.where);

    const result = await pool.query(
      `SELECT COUNT(*)
       FROM trip_alerts ta
       ${scope.join}
       WHERE ${whereParts.join(" AND ")}`,
      params
    );
    res.json({ count: parseInt(result.rows[0].count) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.resolveAlert = async (req, res) => {
  const { id } = req.params;
  try {
    const params = [id];
    const scope = buildAlertScope(req.currentUser, params, "trip_alerts");
    const scopeSql = scope.where
      ? `AND ${scope.where}`
      : "";

    const result = await pool.query(
      `UPDATE trip_alerts
       SET is_resolved = true, resolved_at = NOW()
       WHERE id = $1
       ${scopeSql}
       RETURNING *`,
      params
    );
    if (result.rows.length === 0)
      return res.status(404).json({ message: "Alert not found" });
    res.json({ message: "Alert resolved", alert: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.resolveAllAlerts = async (req, res) => {
  try {
    const params = [];
    const scope = buildAlertScope(req.currentUser, params, "trip_alerts");
    const scopeSql = scope.where
      ? `AND ${scope.where}`
      : "";

    const result = await pool.query(
      `UPDATE trip_alerts
       SET is_resolved = true, resolved_at = NOW()
       WHERE is_resolved = false
       ${scopeSql}
       RETURNING id`,
      params
    );
    res.json({ message: "All alerts resolved", count: result.rowCount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};

exports.deleteAlert = async (req, res) => {
  const { id } = req.params;
  try {
    const params = [id];
    const scope = buildAlertScope(req.currentUser, params, "trip_alerts");
    const scopeSql = scope.where
      ? `AND ${scope.where}`
      : "";

    const result = await pool.query(
      `DELETE FROM trip_alerts
       WHERE id = $1
       ${scopeSql}
       RETURNING id`,
      params
    );
    if (result.rows.length === 0)
      return res.status(404).json({ message: "Alert not found" });
    res.json({ message: "Alert deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};