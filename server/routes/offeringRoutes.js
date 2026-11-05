const express = require('express');

const {
    createOffering,
    createSlot,

    listOfferings,
    getOffering,

    duplicateOfferings,

    updateOffering,
    updateSlot,

    deleteOffering,
    deleteSlot,

    setPublication

} = require('../controllers/offeringController');


const router = express.Router();


/* =========================================================
   REQ 22 + 23
   ========================================================= */

// Req 23
// GET /api/offerings
// GET /api/offerings?term=TERM_ID
router.get(
    '/',
    listOfferings
);


// Req 22
// POST /api/offerings
router.post(
    '/',
    createOffering
);


/* =========================================================
   REQ 24
   Must come before /:id
   ========================================================= */

// POST /api/offerings/duplicate
router.post(
    '/duplicate',
    duplicateOfferings
);


/* =========================================================
   REQ 27
   Must come before /:id
   ========================================================= */

// PATCH /api/offerings/publish
router.patch(
    '/publish',
    setPublication
);


/* =========================================================
   REQ 23 / 25 / 26
   COURSE OFFERING
   ========================================================= */

// Req 23
// GET /api/offerings/:id
router.get(
    '/:id',
    getOffering
);


// Req 25
// PUT /api/offerings/:id
router.put(
    '/:id',
    updateOffering
);


// Req 26
// DELETE /api/offerings/:id
router.delete(
    '/:id',
    deleteOffering
);


/* =========================================================
   SLOT ROUTES
   ========================================================= */

// Req 22
// POST /api/offerings/:id/slots
router.post(
    '/:id/slots',
    createSlot
);


// Req 25
// PUT /api/offerings/:id/slots/:slotId
router.put(
    '/:id/slots/:slotId',
    updateSlot
);


// Req 26
// DELETE /api/offerings/:id/slots/:slotId
router.delete(
    '/:id/slots/:slotId',
    deleteSlot
);


module.exports = router;