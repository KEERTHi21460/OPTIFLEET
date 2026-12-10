const express = require("express");
const router = express.Router();
const ctrl = require("../controllers/adminAssociationController");
const { userContext } = require("../middleware/userContext");

router.use(userContext);

router.get("/", ctrl.getAllAdminAssociations);
router.get("/count", ctrl.getAdminAssociationCount);
router.get("/vehicles", ctrl.getVehiclesDropdown);
router.get("/available-devices", ctrl.getAvailableDevices);
router.post("/", ctrl.createAdminAssociation);
router.put("/:id", ctrl.updateAdminAssociation);
router.delete("/:id", ctrl.deleteAdminAssociation);

module.exports = router;