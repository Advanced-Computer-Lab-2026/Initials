export const slotsOverlap = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime

export function slotAvailabilityMessage(slots, required, chosen) {
  const chosenIds = new Set(chosen.map(slot => slot.id))
  const remaining = required - slots.filter(slot => slot.selected || chosenIds.has(slot.id)).length
  if (remaining <= 0 || !slots.length) return ''
  const alternatives = slots.filter(slot => !slot.selected && !chosenIds.has(slot.id))
  const clashes = slot => slot.conflict || chosen.some(other => slotsOverlap(slot, other))
  const available = alternatives.filter(slot => slot.remainingCapacity > 0 && !clashes(slot))
  if (available.length >= remaining) return ''
  if (alternatives.length && alternatives.every(clashes)) return 'All remaining times clash with your current timetable. Keep this draft incomplete until another assigned time can be changed or the coordinator provides another slot.'
  return 'There are not enough available times with seats to complete these sessions. Keep the draft incomplete and ask the coordinator to resolve the timetable or capacity. Required courses must not be removed just to bypass this issue.'
}
