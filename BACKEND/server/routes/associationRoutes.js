const express = require("express");
const router = express.Router();
const ac = require("../controllers/associationController");
const { userContext } = require("../middleware/userContext"); // ← add this

router.use(userContext); // ← add this

router.get("/vehicles-with-device", ac.getVehiclesWithDevice);
router.get("/drivers", ac.getAvailableDrivers);
router.post("/create", ac.createAssociation);
router.get("/", ac.getAssociations);
router.get("/:id", ac.getAssociationById);
router.put("/:id", ac.updateAssociation);
router.delete("/:id", ac.deleteAssociation);

module.exports = router;