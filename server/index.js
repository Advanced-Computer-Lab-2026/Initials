const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const dns = require("node:dns");

// Force public DNS to fix MongoDB Atlas SRV resolution issues (EBADRESP).
// If you are on a VPN or restricted network and get connection timeouts, 
// comment out the line below.
dns.setServers(['1.1.1.1', '8.8.8.8']);

const ScheduleTemplate = require("./models/ScheduleTemplate");
const scheduleTemplateRoutes = require("./routes/scheduleTemplateRoutes");


require("dotenv").config({
path: path.join(__dirname, ".env"),
});

const app = express();

app.use(express.json());
// Temporary development-only route.
// Replace this guard with real coordinator authentication
// before enabling the feature against the shared database.
app.use(
"/api/schedule-templates",
(req, res, next) => {
    const developmentMode =
    process.env.NODE_ENV !== "production" &&
    process.env.MONGO_DB_NAME === "initials_schedule_dev_jana";

    if (!developmentMode) {
    return res.status(403).json({
        message:
        "This endpoint is currently enabled only for development",
    });
    }

    next();
},
scheduleTemplateRoutes
);

// A simple endpoint to check that the backend is running.
app.get("/api/health", (req, res) => {
const connected = mongoose.connection.readyState === 1;

res.status(connected ? 200 : 503).json({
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
    await mongoose.connect(process.env.MONGO_URI, {dbName: process.env.MONGO_DB_NAME,} );
    await ScheduleTemplate.init();

    console.log("MongoDB connected");

    app.listen(PORT, "127.0.0.1", () => {console.log(`Server running on http://localhost:${PORT}`);
    });
} catch (error) {
    console.error("Database connection failed:", error.message);
    process.exit(1);
}
}

startServer();