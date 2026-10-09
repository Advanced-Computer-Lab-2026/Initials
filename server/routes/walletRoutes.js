const express = require("express");
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const { getMyWallet } = require("../controllers/walletController");

const router = express.Router();

router.get("/me", protect, authorizeRoles('student'), getMyWallet);

module.exports = router;
