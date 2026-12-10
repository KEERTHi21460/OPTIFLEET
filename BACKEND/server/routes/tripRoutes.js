const express = require("express");
const router = express.Router();
const tc = require("../controllers/tripController");
const { userContext } = require("../middleware/userContext");

// ── Geocoding & routing ───────────────────────────────────────
router.get("/geocode",                    tc.geocodePlace);
router.get("/route-alternatives",         tc.getRouteAlternatives);   // ← existing
router.get("/osrm-route-alternatives",    tc.getRouteAlternatives);   // ← ADD THIS (frontend calls this name)
router.get("/osrm-route",                 tc.getOSRMRoute);

// ── Search helpers ────────────────────────────────────────────
router.get("/search/routes",      tc.searchRoutes);
router.get("/search/vehicles",    userContext, tc.searchVehicles);
router.get("/search/drivers",     userContext, tc.searchDrivers);
router.get("/vehicles-dropdown",  userContext, tc.getTripVehicleOptions);

// ── Live tracking ─────────────────────────────────────────────
router.post("/telemetry",                   tc.receiveTelemetry);
router.get("/tracking/all",                 userContext, tc.getAllVehiclesLocation);
router.get("/tracking/:vehicleId/history",  userContext, tc.getVehicleHistory);
router.get("/tracking/:vehicleId",          userContext, tc.getVehicleLocation);

router.get("/trips/:id/stops",  userContext, tc.getTripStops);
router.put("/trips/:id/stops",  userContext, tc.replaceTripStops);

// ── Trip Alerts (MUST be before /:id) ─────────────────────────
router.get("/alerts",               userContext, tc.getAlerts);
router.get("/alerts/count",         userContext, tc.getAlertsCount);
router.patch("/alerts/resolve-all", userContext, tc.resolveAllAlerts);
router.patch("/alerts/:id/resolve", userContext, tc.resolveAlert);
router.delete("/alerts/:id",        userContext, tc.deleteAlert);

// ── Trip CRUD (wildcards always last) ─────────────────────────
router.get("/count",              userContext, tc.getTripCount);
router.post("/create",            userContext, tc.createTrip);
router.get("/",                   userContext, tc.getTrips);
router.get("/:id",                userContext, tc.getTripById);
router.put("/:id",                userContext, tc.updateTrip);
router.patch("/:id/status",       userContext, tc.updateTripStatus);
router.delete("/:id",             userContext, tc.deleteTrip);

module.exports = router;
