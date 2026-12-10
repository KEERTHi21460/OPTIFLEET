const express = require("express");
const router = express.Router();
const multer = require("multer");
const driverController = require("../controllers/driverController");
const { userContext } = require("../middleware/userContext");
const upload = multer({ storage: multer.memoryStorage() });
router.use(userContext);
router.post("/create",  driverController.createDriver);
router.post("/import", upload.single("file"), driverController.importDrivers);
router.get("/",         driverController.getDrivers);
router.get("/count",    driverController.getDriverCount);
router.get("/:id",      driverController.getDriverById);
router.put("/:id",      driverController.updateDriver);
router.delete("/:id",   driverController.deleteDriver);

module.exports = router;
