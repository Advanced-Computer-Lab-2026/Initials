import express from "express";
import {
  listTerms,
  listStudents,
  listSchedulableOfferings,
} from "../controllers/scheduleLookupController.js";

// TEMPORARY read-only lookups for the Schedule Rendering frontend.
// Replace with the owning teams' endpoints when they exist.
const router = express.Router();

router.get("/terms", listTerms);
router.get("/students", listStudents);
router.get("/offerings", listSchedulableOfferings);

export default router;
