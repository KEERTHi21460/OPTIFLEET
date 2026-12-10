const axios = require("axios");

const OSRM_URL = "http://router.project-osrm.org";
const NOMINATIM_URL = "https://nominatim.openstreetmap.org";

// --- Geocode place name to lat/lng ---
exports.geocodePlace = async (req, res) => {
  const { q } = req.query; // ?q=Hyderabad

  if (!q) return res.status(400).json({ message: "Search query is required" });

  try {
    const response = await axios.get(`${NOMINATIM_URL}/search`, {
      params: {
        q,
        format: "json",
        limit: 5,
        countrycodes: "in", // restrict to India
      },
      headers: {
        "User-Agent": "FleetManagementApp/1.0"
      }
    });

    const results = response.data.map((place) => ({
      displayName: place.display_name,
      lat: parseFloat(place.lat),
      lng: parseFloat(place.lon),
    }));

    res.json(results);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Geocoding failed" });
  }
};

// --- Get 3 route alternatives from OSRM ---
exports.getRouteAlternatives = async (req, res) => {
  const { startLat, startLng, endLat, endLng } = req.query;

  if (!startLat || !startLng || !endLat || !endLng)
    return res.status(400).json({ message: "startLat, startLng, endLat, endLng are required" });

  try {
    const response = await axios.get(
      `${OSRM_URL}/route/v1/driving/${startLng},${startLat};${endLng},${endLat}`,
      {
        params: {
          alternatives: 3,        // get up to 3 routes
          steps: false,
          geometries: "geojson",  // polyline as lat/lng array
          overview: "full",
        },
      }
    );

    if (response.data.code !== "Ok")
      return res.status(400).json({ message: "No routes found" });

    const routes = response.data.routes.map((route, index) => ({
      routeIndex:  index + 1,
      distance:    (route.distance / 1000).toFixed(2),   // km
      duration:    formatDuration(route.duration),         // HH:MM:SS
      durationSec: route.duration,
      polyline:    route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
    }));

    res.json({
      totalRoutes: routes.length,
      start: { lat: parseFloat(startLat), lng: parseFloat(startLng) },
      end:   { lat: parseFloat(endLat),   lng: parseFloat(endLng)   },
      routes,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch routes from OSRM" });
  }
};

// --- Format seconds to HH:MM:SS ---
const formatDuration = (seconds) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

// --- Save selected route to trip ---
exports.saveSelectedRoute = async (req, res) => {
  const { tripId, routeIndex, startLat, startLng, endLat, endLng,
          distance, duration, polyline } = req.body;

  if (!tripId || !polyline)
    return res.status(400).json({ message: "tripId and polyline are required" });

  const pool = require("../config/db");

  try {
    // Get association_id from trip
    const tripResult = await pool.query(
      `SELECT t.id, a.id AS association_id
       FROM trips t
       LEFT JOIN associations a ON a.vehicle_id = t.vehicle_id
       WHERE t.id = $1 LIMIT 1`,
      [tripId]
    );

    if (tripResult.rows.length === 0)
      return res.status(404).json({ message: "Trip not found" });

    const associationId = tripResult.rows[0].association_id;

    // Save route
    const routeResult = await pool.query(
      `INSERT INTO routes
        (association_id, vehicle_id, start_lat, start_lng,
         end_lat, end_lng, polyline, distance, deviation_threshold)
       SELECT
         $1, t.vehicle_id, $2, $3, $4, $5, $6, $7, 100
       FROM trips t WHERE t.id = $8
       RETURNING *`,
      [
        associationId, startLat, startLng,
        endLat, endLng,
        JSON.stringify(polyline),
        distance, tripId
      ]
    );

    // Link route to trip
    await pool.query(
      `UPDATE trips SET route_id=$1, distance=$2, duration=$3 WHERE id=$4`,
      [routeResult.rows[0].id, distance, duration, tripId]
    );

    res.status(201).json({
      message: "Route saved and linked to trip",
      route: routeResult.rows[0],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
};