import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

//import dns from "node:dns";
//dns.setServers(["1.1.1.1", "8.8.8.8"]);

//import termRoutes from "./routes/termRoutes.js";
//import courseRoutes from "./routes/courseRoutes.js";
import scheduleTemplateRoutes from "./routes/scheduleTemplateRoutes.js";
import lectureGroupRoutes from "./routes/lectureGroupRoutes.js";
import ScheduleTemplate from "./models/ScheduleTemplate.js";
import LectureGroup from "./models/LectureGroup.js";
import studentScheduleRoutes from "./routes/studentScheduleRoutes.js";
import scheduleLookupRoutes from "./routes/scheduleLookupRoutes.js";

// Load server/.env.
dotenv.config({
  path: fileURLToPath(new URL("./.env", import.meta.url)),
});

const app = express();

app.use(express.json());

// Blocks dev-only routes in production until authentication exists.
function devOnly(message) {
  return (req, res, next) => {
    if (process.env.NODE_ENV === "production") {
      return res.status(403).json({ message });
    }
    next();
  };
}

// ============================================================
// ⚠️  DEV IDENTITY — REMOVE when the Auth team's middleware sets req.user.
// The frontend (and Postman) send:
//   x-test-role:       Student | Advisor | Coordinator | Administrator
//   x-test-student-id: the Student document's MongoDB _id (for students)
// Requests without x-test-role stay unauthenticated (401).
// ============================================================
app.use(
  "/api/students",
  devOnly("Student schedule routes require authentication before production use"),
  (req, res, next) => {
    const role = req.get("x-test-role");
    if (role) {
      req.user = {
        role,
        studentId: req.get("x-test-student-id") || null,
      };
    }
    next();
  },
  studentScheduleRoutes
);

// Temporary read-only lookups used by the schedule frontend's dropdowns.
app.use(
  "/api/schedule-lookups",
  devOnly("Lookup routes are for development only"),
  scheduleLookupRoutes
);

// Coordinator routes. Add coordinator authentication before production use.
app.use(
  "/api/lecture-groups",
  devOnly("Group routes require coordinator authentication before production use"),
  lectureGroupRoutes
);

app.use(
  "/api/schedule-templates",
  devOnly("Schedule routes require coordinator authentication before production use"),
  scheduleTemplateRoutes
);

// Team routes
//app.use("/api/terms", termRoutes);
//app.use("/api/courses", courseRoutes);

// Health check
app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;

  return res.status(connected ? 200 : 503).json({
    message: "University Scheduling API is running",
    database: connected ? "connected" : "disconnected",
  });
});

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is missing from server/.env");
    process.exit(1);
  }

  try {
    // MONGO_DB_NAME picks the database; without it MongoDB uses "test".
    await mongoose.connect(process.env.MONGO_URI, {
      dbName: process.env.MONGO_DB_NAME,
    });

    await Promise.all([ScheduleTemplate.init(), LectureGroup.init()]);

    console.log("MongoDB connected");
    console.log("Database:", mongoose.connection.name);

    app.listen(PORT, "127.0.0.1", () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.name);
    process.exit(1);
  }
}

startServer();
