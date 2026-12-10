const express = require("express");
const router = express.Router();
const { userContext, optionalUserContext } = require("../middleware/userContext");

const {
  getDashboardData,
  getOnlineVehicles,
  getVehiclesOverview,
  getActiveAlarms,
  getActiveAlarmsCount,
  getIdleVehicles,
  getNotifications,                          
  getTrackingDashboardLink,
  getSuperAdminAnalytics
} = require("../controllers/dashboardController");


// Routes
router.get("/dashboard",         getDashboardData);
router.get("/online-vehicles",   optionalUserContext, getOnlineVehicles);
router.get("/idle",              optionalUserContext, getIdleVehicles);
router.get("/vehicles-overview", optionalUserContext, getVehiclesOverview);
router.get("/alarms",            optionalUserContext, getActiveAlarms);
router.get("/notifications",     optionalUserContext, getNotifications); 
router.get("/alarms/count", optionalUserContext, getActiveAlarmsCount);
router.get("/tracking-link",     userContext, getTrackingDashboardLink);
router.get("/superadmin/analytics", userContext, getSuperAdminAnalytics);

module.exports = router;