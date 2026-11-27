const { test } = require('node:test');
const assert = require('node:assert/strict');
const { offeringConflicts } = require('../services/offeringConflicts');
const Offering = require('../models/CourseOffering');
const { setPublication } = require('../controllers/offeringController');

const firstId = '000000000000000000000001';
const secondId = '000000000000000000000002';
const slot = { _id: 'a', type: 'lab', groupNumber: 11, day: 'Monday', startTime: '10:00', endTime: '12:00', room: 'C5', instructor: { _id: 'teacher', fullName: 'Mona' } };
const first = { _id: firstId, term: 'term', course: { courseCode: 'DMET 706' }, slots: [slot] };
const second = { _id: secondId, term: 'term', course: { courseCode: 'CSEN 701' }, slots: [{ ...slot, _id: 'b', startTime: '11:00', endTime: '13:00' }] };

test('conflicts identify both sessions, rooms and instructors on both offerings', () => {
    const result = offeringConflicts([first, second]);
    for (const id of [firstId, secondId]) {
        assert.equal(result.get(id).length, 1);
        assert.match(result.get(id)[0].message, /DMET 706/);
        assert.match(result.get(id)[0].message, /CSEN 701/);
        assert.match(result.get(id)[0].message, /Room C5 and Instructor Mona/);
    }
});

test('different terms, days and adjacent sessions do not conflict', () => {
    for (const other of [
        { ...second, term: 'another-term' },
        { ...second, slots: [{ ...second.slots[0], day: 'Tuesday' }] },
        { ...second, slots: [{ ...second.slots[0], startTime: '12:00' }] },
        { ...second, slots: [{ ...second.slots[0], room: 'C6', instructor: { _id: 'other' } }] },
    ]) assert.equal(offeringConflicts([first, other]).get(firstId).length, 0);
});

test('two slots in one offering produce one warning with both session details', () => {
    const offering = { ...first, slots: [slot, second.slots[0]] };
    const result = offeringConflicts([offering]).get(firstId);
    assert.equal(result.length, 1);
    assert.deepEqual(result[0].resources, ['Room C5', 'Instructor Mona']);
    assert.equal(result[0].sessions.length, 2);
    assert.equal(result[0].sessions[0].courseCode, 'DMET 706');
    assert.equal(result[0].sessions[0].day, 'Monday');
    assert.equal(result[0].sessions[0].room, 'C5');
});

test('publishing rejects timetable conflicts before updating publication status', async () => {
    const originals = [Offering.find, Offering.updateMany];
    let reads = 0;
    let updated = false;
    Offering.find = () => {
        if (!reads++) return Promise.resolve([{ ...first, instructors: ['teacher'], eligibleGroups: [{ major: 'CS', semester: 7 }] }]);
        return { populate() { return this; }, lean: async () => [first, second] };
    };
    Offering.updateMany = async () => { updated = true; };
    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    try {
        await setPublication({ body: { offeringIds: [firstId], isPublished: true } }, res);
        assert.equal(res.code, 400);
        assert.match(res.body.message, /Resolve room and instructor conflicts/);
        assert.equal(updated, false);
    } finally {
        [Offering.find, Offering.updateMany] = originals;
    }
});
