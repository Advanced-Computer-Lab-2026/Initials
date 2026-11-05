const Course = require('../models/Course');

const TYPES = ['core', 'elective', 'huma'];
const { seasons: SEASONS } = require('../../shared/academicOptions.json');
const MAX_ROWS = 2000;

const clean = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');

const toList = (value) => {
  if (Array.isArray(value)) {
    return [...new Set(value.map(clean).filter(Boolean))];
  }

  return [...new Set(String(value ?? '').split(/[;|]/).map(clean).filter(Boolean))];
};

const importCourses = async (req, res) => {
  const rows = req.body?.courses;

  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ message: 'No courses were provided.' });
  }

  if (rows.length > MAX_ROWS) {
    return res.status(400).json({
      message: `Too many rows. The maximum is ${MAX_ROWS}.`,
    });
  }

  try {
    const existing = await Course.find().lean();
    const existingByLower = new Map(
      existing.map((c) => [c.courseCode.toLowerCase(), c])
    );
    const fileCodes = new Set(
      rows.map((r) => clean(r?.courseCode).toLowerCase())
    );

    const errors = [];
    const seen = new Set();
    const prepared = [];

    rows.forEach((raw, i) => {
      const r = raw || {};
      const row = i + 2;
      const errs = [];

      const courseCode = clean(r.courseCode);
      const lower = courseCode.toLowerCase();
      const name = clean(r.name);
      const creditHours = Number(r.creditHours);
      const recommendedSemester = Number(r.recommendedSemester);
      const courseType = String(r.courseType ?? '').trim().toLowerCase();

      const facultyMajor = toList(r.facultyMajor);

      const requestedSeasons = toList(r.offeringSeason);
      // Plain "Summer" means both summer rounds, so files written before the rounds existed
      // still import. Anything else that is not a season is named in the error.
      const unknownSeasons = [];
      const offeringSeason = [...new Set(requestedSeasons.flatMap((value) => {
        const match = SEASONS.find((season) => season.toLowerCase() === value.toLowerCase());
        if (match) return [match];
        if (value.toLowerCase() === 'summer') return SEASONS.filter((season) => season.startsWith('Summer'));
        unknownSeasons.push(value);
        return [];
      }))];

      const prereqCodes = toList(r.prerequisites);

      if (!courseCode) {
        errs.push('Course code is required');
      } else if (seen.has(lower)) {
        errs.push(`Duplicate course code "${courseCode}" in the file`);
      }

      seen.add(lower);

      if (!name) errs.push('Name is required');

      if (!facultyMajor.length) {
        errs.push('At least one faculty/major is required');
      }

      if (!(creditHours > 0 && creditHours <= 12)) {
        errs.push('Credit hours must be a number between 1 and 12');
      }

      if (!TYPES.includes(courseType)) {
        errs.push('Course type must be core, elective or huma');
      }

      if (
        !Number.isInteger(recommendedSemester) ||
        recommendedSemester < 1 ||
        recommendedSemester > 10
      ) {
        errs.push('Recommended semester must be 1 to 10');
      }

      if (!requestedSeasons.length) {
        errs.push('At least one offering season is required');
      } else if (unknownSeasons.length) {
        errs.push(`${unknownSeasons.map((value) => `"${value}"`).join(' and ')} ${unknownSeasons.length === 1 ? 'is not an offering season' : 'are not offering seasons'}. Use ${SEASONS.join(', ')}, or Summer for both rounds`);
      }

      prereqCodes.forEach((p) => {
        const pl = p.toLowerCase();

        if (pl === lower) {
          errs.push('A course cannot be its own prerequisite');
        } else if (!existingByLower.has(pl) && !fileCodes.has(pl)) {
          errs.push(`Unknown prerequisite "${p}"`);
        }
      });

      if (errs.length) {
        errs.forEach((message) =>
          errors.push({ row, courseCode, message })
        );
      } else {
        const match = existingByLower.get(lower);

        prepared.push({
          lower,
          prereqCodes,
          isNew: !match,
          code: match ? match.courseCode : courseCode,
          fields: {
            name,
            creditHours,
            courseType,
            facultyMajor,
            recommendedSemester,
            offeringSeason,
          },
        });
      }
    });

    if (errors.length) {
      return res.status(400).json({
        message: `Import rejected: ${errors.length} problem${
          errors.length > 1 ? 's' : ''
        } found. No courses were changed.`,
        errors,
      });
    }

    const before = prepared
      .filter((p) => !p.isNew)
      .map((p) => existingByLower.get(p.lower));

    const createdCodes = prepared
      .filter((p) => p.isNew)
      .map((p) => p.code);

    try {
      await Course.bulkWrite(
        prepared.map((p) => ({
          updateOne: {
            filter: { courseCode: p.code },
            update: { $set: p.fields },
            upsert: true,
          },
        }))
      );

      const all = await Course.find({}, 'courseCode').lean();
      const idByLower = new Map(
        all.map((c) => [c.courseCode.toLowerCase(), c._id])
      );

      await Course.bulkWrite(
        prepared.map((p) => ({
          updateOne: {
            filter: { courseCode: p.code },
            update: {
              $set: {
                prerequisites: p.prereqCodes.map((c) =>
                  idByLower.get(c.toLowerCase())
                ),
              },
            },
          },
        }))
      );
    } catch (writeError) {
      try {
        if (createdCodes.length) {
          await Course.deleteMany({
            courseCode: { $in: createdCodes },
          });
        }

        if (before.length) {
          await Course.bulkWrite(
            before.map((doc) => ({
              replaceOne: {
                filter: { _id: doc._id },
                replacement: doc,
              },
            }))
          );
        }
      } catch (rollbackError) {
        console.error(
          'Course import rollback failed:',
          rollbackError.message
        );
      }

      throw writeError;
    }

    const created = createdCodes.length;
    const updated = prepared.length - created;

    return res.status(200).json({
      message: `Imported ${prepared.length} course${
        prepared.length > 1 ? 's' : ''
      }: ${created} created, ${updated} updated.`,
      created,
      updated,
    });
  } catch (error) {
    return res.status(500).json({
      message: 'Import failed. The changes were rolled back.',
      error: error.message,
    });
  }
};

module.exports = { importCourses };
