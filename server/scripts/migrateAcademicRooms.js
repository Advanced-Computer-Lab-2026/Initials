const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const { EJSON } = require('bson');
const Term = require('../models/Term');
const CourseOffering = require('../models/CourseOffering');
const Course = require('../models/Course');
const { Slot } = require('../models/Slot');
const { isStudyDay, validTimeRange, intervalsOverlap } = require('../utils/roomAvailability');
const { indexRooms, resolveAssignedRoom, availableRoomFor, roomAssignmentProblem,
  loadRoomInventory, withRoomWrite } = require('../services/physicalRooms');

const id = value => String(value);
const knownPlaceholder = value => !value || /-\d+-(lecture|tutorial|lab)$/i.test(value) || /^demo\s/i.test(value);
const validSlot = slot => isStudyDay(slot.day) && validTimeRange(slot.startTime, slot.endTime);

async function buildPlan(termId, session = null) {
  const inventory = indexRooms(await loadRoomInventory(session));
  const terms = await Term.find(termId ? { _id: termId } : {}).select('season academicYear').session(session).lean();
  if (termId && !terms.length) throw Error('Academic semester not found.');
  const offerings = await CourseOffering.find().select('term course slots').session(session).lean();
  const termById = new Map(terms.map(term => [id(term._id), term.season + ' ' + term.academicYear]));
  const selected = offerings.filter(offering => termById.has(id(offering.term)));
  const slotParents = new Map();
  for (const offering of offerings) {
    for (const slotId of offering.slots) {
      const parents = slotParents.get(id(slotId)) ?? new Set();
      parents.add(id(offering.term));
      slotParents.set(id(slotId), parents);
    }
  }
  const slotIds = [...new Set(selected.flatMap(offering => offering.slots.map(id)))];
  const slots = await Slot.find({ _id: { $in: slotIds } }).session(session).lean();
  const courses = await Course.find({ _id: { $in: selected.map(offering => offering.course) } })
    .select('courseCode').session(session).lean();
  const byId = new Map(slots.map(slot => [id(slot._id), slot]));
  const codeById = new Map(courses.map(course => [id(course._id), course.courseCode]));
  const changes = new Map();
  const unresolved = [];
  const existingIssues = [];
  for (const [term, semester] of [...termById].sort(([a], [b]) => a.localeCompare(b))) {
    const entries = new Map();
    for (const offering of selected.filter(item => id(item.term) === term)) {
      for (const slotId of offering.slots) entries.set(id(slotId), { slot: byId.get(id(slotId)), course: codeById.get(id(offering.course)) });
    }
    const occupied = [];
    const ordered = [...entries].sort(([a, x], [b, y]) =>
      (y.slot?.capacity ?? 0) - (x.slot?.capacity ?? 0) || a.localeCompare(b));
    const pending = [];
    for (const [slotId, { slot, course }] of ordered) {
      const entry = { semester, course, slotId, before: slot?.room ?? null, type: slot?.type, day: slot?.day,
        startTime: slot?.startTime, endTime: slot?.endTime, seats: slot?.capacity };
      if (!slot || !validSlot(slot)) {
        unresolved.push({ ...entry, reason: 'Missing slot or invalid weekday/time.' });
        continue;
      }
      const room = resolveAssignedRoom(slot, inventory);
      if (!room) {
        if (knownPlaceholder(slot.room) && slotParents.get(slotId).size === 1) pending.push({ slot, entry });
        else unresolved.push({ ...entry, reason: 'Room code/reference requires inventory or shared-slot review.' });
        continue;
      }
      const problem = roomAssignmentProblem(slot, room);
      if (problem) existingIssues.push({ ...entry, reason: problem });
      for (const other of occupied) {
        if (other.day === slot.day && id(other.roomId) === id(room._id) && intervalsOverlap(other, slot)) {
          existingIssues.push({ ...entry, reason: 'Existing room overlap with slot ' + id(other._id) + '.' });
        }
      }
      occupied.push({ ...slot, roomId: room._id });
      if (id(slot.roomId) !== id(room._id) || slot.room !== room.code) changes.set(slotId,
        { ...entry, after: room.code, roomId: id(room._id), kind: 'link existing room' });
    }
    for (const { slot, entry } of pending) {
      const room = availableRoomFor(slot, inventory, occupied);
      if (!room) {
        unresolved.push({ ...entry, reason: 'No free room has the required type and capacity.' });
        continue;
      }
      occupied.push({ ...slot, roomId: room._id });
      changes.set(entry.slotId, { ...entry, after: room.code, roomId: id(room._id), kind: 'replace placeholder' });
    }
  }
  const plan = { database: mongoose.connection.name, changes: [...changes.values()], unresolved, existingIssues };
  const snapshot = slots.filter(slot => changes.has(id(slot._id))).sort((a, b) => id(a._id).localeCompare(id(b._id)));
  const fingerprint = createHash('sha256').update(EJSON.stringify({ plan, snapshot })).digest('hex');
  return { plan: { ...plan, fingerprint }, snapshot };
}

async function main() {
  require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
  const args = process.argv.slice(2);
  const flag = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
  const termId = flag('--term');
  const expected = flag('--apply');
  const backup = flag('--backup');
  const report = flag('--report');
  if (args.includes('--apply') && (!/^[a-f0-9]{64}$/.test(expected ?? '') || !backup)) {
    throw Error('Apply requires the reviewed fingerprint and a new --backup file.');
  }
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, {
    autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000,
  });
  const initial = await buildPlan(termId);
  if (report) await fs.writeFile(report, JSON.stringify(initial.plan, null, 2), { flag: 'wx', mode: 0o600 });
  if (expected && initial.plan.fingerprint !== expected) throw Error('The plan changed. Review a new dry run before applying.');
  if (backup) {
    const contents = EJSON.stringify({ database: mongoose.connection.name, fingerprint: expected, slots: initial.snapshot });
    await fs.writeFile(backup, contents, { flag: 'wx', mode: 0o600 });
    if (await fs.readFile(backup, 'utf8') !== contents) throw Error('Backup verification failed.');
  }
  if (expected) {
    await withRoomWrite(null, async session => {
      const current = await buildPlan(termId, session);
      if (current.plan.fingerprint !== expected) throw Error('Records changed after backup. Review a new dry run.');
      if (!current.plan.changes.length) return;
      const updates = current.plan.changes.map(change => ({ updateOne: {
        filter: { _id: new mongoose.Types.ObjectId(change.slotId) },
        update: { $set: { room: change.after, roomId: new mongoose.Types.ObjectId(change.roomId) } },
      } }));
      const result = await Slot.collection.bulkWrite(updates, { session });
      if (result.matchedCount !== updates.length) throw Error('A slot could not be updated.');
    });
  }
  console.log(JSON.stringify({
    mode: expected ? 'applied' : 'dry run',
    fingerprint: initial.plan.fingerprint,
    linkedExisting: initial.plan.changes.filter(change => change.kind === 'link existing room').length,
    replacementProposals: initial.plan.changes.filter(change => change.kind === 'replace placeholder').length,
    unresolved: initial.plan.unresolved.length,
    existingIssues: initial.plan.existingIssues.length,
    ...(report ? { report } : { details: initial.plan }),
  }, null, 2));
}

if (require.main === module) {
  main().catch(error => { console.error(error.name + ': ' + error.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
module.exports = { buildPlan };