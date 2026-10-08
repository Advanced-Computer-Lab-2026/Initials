const express = require('express');
const { listUsers, setUserStatus } = require('../controllers/userController');

const router = express.Router();
router.get('/', listUsers);
router.patch('/:id/status', setUserStatus);
module.exports = router;
