import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import coordinatorReadRoutes from "./routes/coordinatorReadRoutes.js";
//import dns from "node:dns";
import cors from "cors";

// Force public DNS to fix MongoDB Atlas SRV resolution (EBADRESP).
// If teammates are on VPN or restricted networks, they may need to comment this out.
//dns.setServers(["1.1.1.1", "8.8.8.8"]);

//import termRoutes from "./routes/termRoutes.js";
//import courseRoutes from "./routes/courseRoutes.js";
import scheduleTemplateRoutes from "./routes/scheduleTemplateRoutes.js";
import ScheduleTemplate from "./models/ScheduleTemplate.js";
import studentScheduleRoutes from "./routes/studentScheduleRoutes.js";

// Load server/.env.
dotenv.config({
  path: fileURLToPath(new URL("./.env", import.meta.url)),
});

const app = express();
app.use(
  cors({
    origin: "http://localhost:5173",
    credentials: false,
  })
);
app.use(express.json());

// ============================================================
// ⚠️  TEMPORARY DEV MOCK — REMOVE BEFORE MERGING TO MAIN  ⚠️
// Fakes req.user so we can test Reqs 30-34 before Auth team is ready.
// ============================================================
app.use("/api/students", (req, res, next) => {
  const segments = req.path.split("/").filter(Boolean);
  const urlStudentId = segments[0] || null;

  console.log("Mock path:", req.path, "segments:", segments);

  req.user = {
    role: req.headers["x-test-role"] || "Student",
    studentId: req.headers["x-test-student-id"] || urlStudentId,
  };
  next();
});

// Temporary development access, pending authentication integration.
app.use(
  "/api/students",
  (req, res, next) => {
    if (process.env.NODE_ENV === "production") {
      return res.status(403).json({
        message:
          "Student schedule routes require authentication before production use",
      });
    }
    next();
  },
  studentScheduleRoutes
);

// Team routes
//app.use("/api/terms", termRoutes);
//app.use("/api/courses", courseRoutes);

// Temporary development access.
// Add coordinator authentication before production use.
app.use(
  "/api/schedule-templates",
  (req, res, next) => {
    if (process.env.NODE_ENV === "production") {
      return res.status(403).json({
        message:
          "Schedule routes require coordinator authentication before production use",
      });
    }
    next();
  },
  scheduleTemplateRoutes
);

// ⚠️ TEMPORARY DEV READ ENDPOINTS — remove when official endpoints land.
app.use("/api", coordinatorReadRoutes);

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
    await mongoose.connect(process.env.MONGO_URI);
    await ScheduleTemplate.init();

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