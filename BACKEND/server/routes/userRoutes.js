const express = require("express");
const router = express.Router();
const userController = require("../controllers/userController");
const { userContext } = require("../middleware/userContext");

router.use(userContext);
router.get("/count",         userController.getUserCount);
router.get("/assignable",   userController.getAssignableUsers);
router.get("/clients",       userController.getClients);  // ← moved UP here
router.post("/",             userController.createUser);
router.get("/",              userController.getUsers);
router.get("/:client_id",    userController.getUserById);
router.put("/:client_id",    userController.updateUser);
router.delete("/:client_id", userController.deleteUser);

module.exports = router;