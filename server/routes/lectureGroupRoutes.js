import express from "express";
import {
  listLectureGroups,
  getLectureGroup,
  createLectureGroup,
  updateLectureGroup,
  deleteLectureGroup,
} from "../controllers/lectureGroupController.js";

const router = express.Router();

router.get("/", listLectureGroups);
router.post("/", createLectureGroup);
router.get("/:id", getLectureGroup);
router.put("/:id", updateLectureGroup);
router.delete("/:id", deleteLectureGroup);

export default router;
