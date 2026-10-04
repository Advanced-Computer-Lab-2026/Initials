import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

//import dns from "node:dns";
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

app.use(express.json());
// Temporary development access, pending authentication integration.
// ============================================================
// ⚠️  TEMPORARY DEV MOCK — REMOVE BEFORE MERGING TO MAIN  ⚠️
// Fakes req.user so we can test Reqs 30-32 before Auth team is ready.
// ============================================================
/*app.use("/api/students", (req, res, next) => {
  const segments = req.path.split("/").filter(Boolean);   // ← line A
  const urlStudentId = segments[0] || null;                // ← line B

  console.log("Mock path:", req.path, "segments:", segments);  // ← line C

  req.user = {
    role: req.headers["x-test-role"] || "Student",
    studentId: req.headers["x-test-student-id"] || urlStudentId,
  };
  next();
});*/

// Temporary local identity for testing Requirement 33.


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
// TEMPORARY DEV MOCK — REMOVE BEFORE MERGING TO MAIN
//app.use("/api/students", (req, res, next) => {
  // req.params isn't available at this stage — extract from the path.
  // At this mount point, req.path is relative: /<studentId>/schedule etc.
//const segments = req.path.split("/").filter(Boolean);
//const urlStudentId = segments[0] || null;

//req.user = {
    //role: req.headers["x-test-role"] || "Student",
    //studentId: req.headers["x-test-student-id"] || urlStudentId,
//};
//next();
//});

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
    // Use the database selected by the URI.
    // If none is specified, the default is "test".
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