const { normalizeRoomCode } = require('../utils/roomAvailability');
const idOf = value => String(value?._id ?? value);

function offeringConflicts(offerings) {
    const conflicts = new Map(offerings.map(offering => [idOf(offering), []]));
    const timetable = new Map();

    function describe(offering, slot) {
        return `${offering.course?.courseCode || 'Course'} ${slot.type} ${slot.groupNumber}, ${slot.day} ${slot.startTime}-${slot.endTime}, room ${slot.room}`;
    }

    function sessionDetails(offering, slot) {
        return {
            id: idOf(slot),
            courseCode: offering.course?.courseCode || 'Course',
            type: slot.type,
            groupNumber: slot.groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room,
        };
    }

    for (const offering of offerings) {
        for (const slot of offering.slots || []) {
            const key = `${idOf(offering.term)}:${slot.day}`;
            const previous = timetable.get(key) || [];
            for (const entry of previous) {
                const other = entry.slot;
                if (idOf(slot) === idOf(other) || slot.startTime >= other.endTime || other.startTime >= slot.endTime) continue;
                const resources = [];
                const sameRoom = slot.roomId && other.roomId
                    ? idOf(slot.roomId) === idOf(other.roomId)
                    : normalizeRoomCode(slot.room) && normalizeRoomCode(slot.room) === normalizeRoomCode(other.room);
                if (sameRoom) resources.push(`Room ${slot.room}`);
                if (slot.instructor && other.instructor && idOf(slot.instructor) === idOf(other.instructor)) {
                    resources.push(`Instructor ${slot.instructor.fullName || other.instructor.fullName || ''}`.trim());
                }
                if (!resources.length) continue;
                const resource = resources.join(' and ');
                const details = {
                    id: [idOf(slot), idOf(other)].sort().join(':'),
                    resources,
                    sessions: [sessionDetails(offering, slot), sessionDetails(entry.offering, other)],
                };
                conflicts.get(idOf(offering)).push({
                    ...details,
                    slotId: idOf(slot),
                    message: `${describe(offering, slot)} overlaps with ${describe(entry.offering, other)}. ${resource} is booked for both sessions.`,
                });
                if (idOf(offering) !== idOf(entry.offering)) conflicts.get(idOf(entry.offering)).push({
                    ...details,
                    slotId: idOf(other),
                    message: `${describe(entry.offering, other)} overlaps with ${describe(offering, slot)}. ${resource} is booked for both sessions.`,
                });
            }
            previous.push({ offering, slot });
            timetable.set(key, previous);
        }
    }
    return conflicts;
}

module.exports = { offeringConflicts };
