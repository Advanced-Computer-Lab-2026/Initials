const express = require("express");
const fakeAuthWallet = require("../middleware/fakeAuthWallet");
const { getMyWallet } = require("../controllers/walletController");

const router = express.Router();

router.get("/me", fakeAuthWallet, getMyWallet);

module.exports = router;
