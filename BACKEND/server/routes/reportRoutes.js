const express = require('express');
const router = express.Router();
const { userContext } = require('../middleware/userContext');
const { generateReport } = require('../controllers/reportController');

router.post('/generate', userContext, generateReport);

module.exports = router;
