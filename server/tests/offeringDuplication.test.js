const { test } = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const Term = require('../models/Term');
const Offering = require('../models/CourseOffering');
const { Slot } = require('../models/Slot');
const { duplicateOfferings } = require('../controllers/offeringController');

test('duplication batches slot reads/writes while preserving conflicts, drafts, skips and empty seats', async () => {
  const originals = [Term.findById, Offering.find, Offering.create, Course.find, Slot.find, Slot.insertMany];
  const source = '000000000000000000000001';
  const target = '000000000000000000000002';
  const slot = { type: 'lecture', groupNumber: 1, day: 'Sunday', startTime: '08:00', endTime: '10:00', room: 'A', capacity: 30, assignedCount: 29, instructor: 'teacher' };
  const query = value => ({ select() { return this; }, async lean() { return value; } });
  let reads = 0;
  let batches = 0;
  const saved = [];
  Term.findById = async id => ({ _id: id, season: 'Winter' });
  Offering.find = filter => query(filter.term === source ? [
    { course: 'c1', slots: ['s1', 's2'], instructors: ['teacher'], eligibleGroups: [{ major: 'CS', semester: 1 }] },
    { course: 'c2', slots: [] },
  ] : [{ course: 'c2', slots: ['existing'] }]);
  Course.find = () => query([{ _id: 'c1', courseCode: 'CSEN 101' }, { _id: 'c2', courseCode: 'CSEN 102' }]);
  Slot.find = filter => {
    reads++;
    return query(filter._id.$in.includes('existing') ? [{ ...slot, room: 'B' }] : [
      { ...slot, _id: 's1' }, { ...slot, _id: 's2', room: 'C', instructor: 'other' },
    ]);
  };
  Offering.create = async data => {
    const doc = { ...data, _id: 'copy', async save() { saved.push(this); } };
    assert.equal(data.isPublished, false);
    return doc;
  };
  Slot.insertMany = async copies => {
    batches++;
    assert.equal(copies.length, 2);
    assert.ok(copies.every(copy => copy.assignedCount === 0 && copy.capacity === 30));
    return copies.map((copy, i) => ({ ...copy, _id: `copy-${i}` }));
  };
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  try {
    await duplicateOfferings({ body: { sourceTermId: source, targetTermId: target } }, res);
    assert.equal(res.code, 201);
    assert.equal(res.body.copiedCount, 1);
    assert.equal(res.body.skippedCount, 1);
    assert.equal(res.body.conflictCount, 1);
    assert.match(res.body.conflicts[0].conflict, /instructor/);
    assert.equal(reads, 2);
    assert.equal(batches, 1);
    assert.deepEqual(saved[0].slots, ['copy-0', 'copy-1']);
  } finally {
    [Term.findById, Offering.find, Offering.create, Course.find, Slot.find, Slot.insertMany] = originals;
  }
});
