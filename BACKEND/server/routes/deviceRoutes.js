const express = require("express");
const router = express.Router();
const multer = require("multer");
const deviceController = require("../controllers/deviceController");
const { userContext } = require("../middleware/userContext");
const upload = multer({ storage: multer.memoryStorage() });

router.use(userContext);

router.post("/create",  deviceController.createDevice);
router.post("/import", upload.single("file"), deviceController.importDevices);
router.get("/",         deviceController.getDevices);
router.get("/count",    deviceController.getDeviceCount);
router.get("/silence-report", deviceController.getDeviceSilenceReport);
router.get("/assignable-users", deviceController.getAssignableUsers);
router.get("/:id",      deviceController.getDeviceById);
router.put("/:id",      deviceController.updateDevice);
router.delete("/:id",   deviceController.deleteDevice);

module.exports = router;
