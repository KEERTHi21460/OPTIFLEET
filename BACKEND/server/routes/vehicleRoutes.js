const express = require("express");
const router = express.Router();
const multer = require("multer");
const vehicleController = require("../controllers/vehicleController");
const { userContext } = require("../middleware/userContext");
const upload = multer({ storage: multer.memoryStorage() });
router.use(userContext);
router.post("/create",  vehicleController.createVehicle);
router.post("/import", upload.single("file"), vehicleController.importVehicles);
router.get("/",         vehicleController.getVehicles);
router.get("/count",    vehicleController.getVehicleCount);
router.get("/:id",      vehicleController.getVehicleById);
router.put("/:id",      vehicleController.updateVehicle);
router.delete("/:id",   vehicleController.deleteVehicle);

module.exports = router;
