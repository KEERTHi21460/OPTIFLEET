const express = require("express");
const router = express.Router();
const { register, login, validateSession, forgotPassword, resetPassword, sendOnboardingEmail } = require("../controllers/authController");

router.post("/register", register);
router.post("/login", login);
router.post("/session", validateSession);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
router.post("/send-onboarding", sendOnboardingEmail);

module.exports = router;