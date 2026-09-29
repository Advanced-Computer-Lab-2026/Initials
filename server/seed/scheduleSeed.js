const mongoose = require("mongoose");
const path = require("path");

const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const Slot = require("../models/Slot");

require("dotenv").config({
path: path.join(__dirname, "../.env"),
});

// Reuse an existing record, or create it if it doesn't exist.
async function findOrCreate(Model, filter, data) {
const existing = await Model.findOne(filter);

if (existing) {
    return existing;
}

return Model.create({
    ...filter,
    ...data,
});
}

async function seed() {
try {
    if (
    process.env.MONGO_DB_NAME !== "initials_schedule_dev_jana"
    ) {
    throw new Error(
        "Select initials_schedule_dev_jana before running this script"
    );
    }

    if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing");
    }

    await mongoose.connect(process.env.MONGO_URI, {
    dbName: process.env.MONGO_DB_NAME,
    });

    // Wait for the models' indexes to be ready.
    await AcademicTerm.init();
    await Course.init();
    await CourseOffering.init();
    await Slot.init();

    // 1. Academic term
    const term = await findOrCreate(
    AcademicTerm,
    {
        academicYear: "2026/2027",
        season: "Winter",
    },
    {}
    );

    // 2. Course
    const course = await findOrCreate(
    Course,
    {
        code: "CSEN 301",
    },
    {
        name: "Data Structures and Algorithms",
        creditHours: 6,
    }
    );

    // 3. Published offering for this course and term
    const offering = await findOrCreate(
    CourseOffering,
    {
        course: course._id,
        term: term._id,
    },
    {
        eligibleGroups: [
        { major: "CS", semester: 3 },
        { major: "DMET", semester: 3 },
        ],
        isPublished: true,
        requiredSessions: {
        lecture: 1,
        tutorial: 1,
        lab: 1,
        },
    }
    );

    // Example teaching times and rooms for development only.
    const sampleSlots = [
    {
        type: "Lecture",
        groupNumber: "1",
        day: "Sunday",
        startTime: "09:00",
        endTime: "11:00",
        room: "C1",
        maxCapacity: 100,
    },
    {
        type: "Tutorial",
        groupNumber: "1",
        day: "Monday",
        startTime: "11:00",
        endTime: "13:00",
        room: "C2",
        maxCapacity: 30,
    },
    {
        type: "Lab",
        groupNumber: "1",
        day: "Tuesday",
        startTime: "13:00",
        endTime: "15:00",
        room: "D1",
        maxCapacity: 25,
    },
    ];

    // 4. Create or reuse the three sessions
    const savedSlots = [];

    for (const slotData of sampleSlots) {
    const slot = await findOrCreate(
        Slot,
        {
        courseOffering: offering._id,
        type: slotData.type,
        groupNumber: slotData.groupNumber,
        day: slotData.day,
        startTime: slotData.startTime,
        },
        slotData
    );

    savedSlots.push(slot);
    }

    console.log("\nDevelopment data is ready");
    console.log("Database:", mongoose.connection.name);
    console.log("Term ID:", term._id.toString());
    console.log("Course ID:", course._id.toString());
    console.log("Offering ID:", offering._id.toString());

    for (const slot of savedSlots) {
    console.log(`${slot.type} slot ID: ${slot._id}`);
    }

    // Print a request body to use when the create API is ready.
    const templateBody = {
    term: term._id.toString(),
    major: "CS",
    semester: 3,
    studyGroup: "1",
    slots: savedSlots.map((slot) => slot._id.toString()),
    };

    console.log("\nSave this JSON for our upcoming Postman request:");
    console.log(JSON.stringify(templateBody, null, 2));
} catch (error) {
    // Redact a MongoDB URI if one appears in an error message.
    const safeMessage = String(error.message).replace(
    /mongodb(?:\+srv)?:\/\/\S+/gi,
    "[connection string hidden]"
    );

    console.error(`Seed failed (${error.name}): ${safeMessage}`);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}
}

seed();