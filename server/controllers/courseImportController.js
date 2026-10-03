import Course from '../models/Course.js';

// Req 128: import many courses from CSV rows (already parsed by the frontend).
// All-or-nothing: if any row is invalid, nothing is written.

const TYPES = ['core', 'elective', 'huma'];
const SEASONS = ['Winter', 'Spring', 'Summer'];
const MAX_ROWS = 2000;
const clean = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');

const importCourses = async (req, res) => {
    const rows = req.body?.courses;
    if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(400).json({ message: 'No courses were provided.' });
    }
    if (rows.length > MAX_ROWS) {
        return res.status(400).json({ message: `Too many rows. The maximum is ${MAX_ROWS}.` });
    }

    try {
        const existing = await Course.find().lean();
        const existingByLower = new Map(existing.map((c) => [c.courseCode.toLowerCase(), c]));
        const fileCodes = new Set(rows.map((r) => clean(r?.courseCode).toLowerCase()));

        /* ---- 1. Validate every row, collect all problems ---- */
        const errors = [];
        const seen = new Set();
        const prepared = [];

        rows.forEach((raw, i) => {
            const r = raw || {};
            const row = i + 2; // line number in the CSV (line 1 is the header)
            const errs = [];

            const courseCode = clean(r.courseCode);
            const lower = courseCode.toLowerCase();
            const name = clean(r.name);
            const facultyMajor = clean(r.facultyMajor);
            const creditHours = Number(r.creditHours);
            const recommendedSemester = Number(r.recommendedSemester);
            const courseType = String(r.courseType ?? '').trim().toLowerCase();
            const offeringSeason = SEASONS.find(
                (s) => s.toLowerCase() === String(r.offeringSeason ?? '').trim().toLowerCase()
            );
            const rawPrereqs = Array.isArray(r.prerequisites)
                ? r.prerequisites
                : String(r.prerequisites ?? '').split(/[;|]/);
            const prereqCodes = [...new Set(rawPrereqs.map(clean).filter(Boolean))];

            if (!courseCode) errs.push('Course code is required');
            else if (seen.has(lower)) errs.push(`Duplicate course code "${courseCode}" in the file`);
            seen.add(lower);
            if (!name) errs.push('Name is required');
            if (!facultyMajor) errs.push('Faculty/major is required');
            if (!(creditHours > 0 && creditHours <= 12)) errs.push('Credit hours must be a number between 1 and 12');
            if (!TYPES.includes(courseType)) errs.push('Course type must be core, elective or huma');
            if (!Number.isInteger(recommendedSemester) || recommendedSemester < 1 || recommendedSemester > 10) {
                errs.push('Recommended semester must be 1 to 10');
            }
            if (!offeringSeason) errs.push('Offering season must be Winter, Spring or Summer');
            prereqCodes.forEach((p) => {
                const pl = p.toLowerCase();
                if (pl === lower) errs.push('A course cannot be its own prerequisite');
                else if (!existingByLower.has(pl) && !fileCodes.has(pl)) errs.push(`Unknown prerequisite "${p}"`);
            });

            if (errs.length) errs.forEach((message) => errors.push({ row, courseCode, message }));
            else {
                const match = existingByLower.get(lower); // reuse the stored spelling so no duplicate is created
                prepared.push({
                    lower, prereqCodes, isNew: !match, code: match ? match.courseCode : courseCode,
                    fields: { name, creditHours, courseType, facultyMajor, recommendedSemester, offeringSeason },
                });
            }
        });

        if (errors.length) {
            return res.status(400).json({
                message: `Import rejected: ${errors.length} problem${errors.length > 1 ? 's' : ''} found. No courses were changed.`,
                errors,
            });
        }

        /* ---- 2. Write. Snapshot first so a failure can be undone ---- */
        const before = prepared.filter((p) => !p.isNew).map((p) => existingByLower.get(p.lower));
        const createdCodes = prepared.filter((p) => p.isNew).map((p) => p.code);

        try {
            // Pass 1: create or update the course fields
            await Course.bulkWrite(prepared.map((p) => ({
                updateOne: { filter: { courseCode: p.code }, update: { $set: p.fields }, upsert: true },
            })));

            // Pass 2: now every course exists, so prerequisite codes can become ids
            const all = await Course.find({}, 'courseCode').lean();
            const idByLower = new Map(all.map((c) => [c.courseCode.toLowerCase(), c._id]));
            await Course.bulkWrite(prepared.map((p) => ({
                updateOne: {
                    filter: { courseCode: p.code },
                    update: { $set: { prerequisites: p.prereqCodes.map((c) => idByLower.get(c.toLowerCase())) } },
                },
            })));
        } catch (writeError) {
            try {
                if (createdCodes.length) await Course.deleteMany({ courseCode: { $in: createdCodes } });
                if (before.length) {
                    await Course.bulkWrite(before.map((doc) => ({
                        replaceOne: { filter: { _id: doc._id }, replacement: doc },
                    })));
                }
            } catch (rollbackError) {
                console.error('Course import rollback failed:', rollbackError.message);
            }
            throw writeError;
        }

        const created = createdCodes.length;
        const updated = prepared.length - created;
        res.status(200).json({
            message: `Imported ${prepared.length} course${prepared.length > 1 ? 's' : ''}: ${created} created, ${updated} updated.`,
            created,
            updated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Import failed. The changes were rolled back.', error: error.message });
    }
};

export { importCourses };