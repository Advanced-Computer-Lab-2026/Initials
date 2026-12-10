import { dayLabel, rangeLabel } from './cairoFormat'

export default function StaffSlotDetails({ slot, evaluator }) {
  return <dl className="eval-slot-facts">
      <div><dt>Date</dt><dd>{dayLabel(slot.start)}</dd></div>
      <div><dt>Time (Cairo)</dt><dd>{rangeLabel(slot.start, slot.end)}</dd></div>
      <div><dt>Room</dt><dd>{slot.room}</dd></div>
      {evaluator && <div><dt>Evaluator</dt><dd>{evaluator}</dd></div>}
  </dl>
}
