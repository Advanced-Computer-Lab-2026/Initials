import { sessionGroupName } from '../utils/groups'

const SELECTED = {
  lecture: 'border-lecture bg-lecture-soft ring-1 ring-lecture',
  tutorial: 'border-tutorial bg-tutorial-soft ring-1 ring-tutorial',
  lab: 'border-lab bg-lab-soft ring-1 ring-lab',
};

// One selectable session in the group / tutorial editors.
// `blockedReason` disables it and explains why (e.g. "Day off").
export default function SlotOption({ slot, selected, blockedReason, readOnly, onToggle }) {
  const blocked = Boolean(blockedReason) && !selected;

  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={readOnly || blocked}
      onClick={onToggle}
      title={blockedReason || undefined}
      className={`rounded-md border px-3 py-2 text-left text-sm disabled:cursor-not-allowed ${
        selected
          ? `${SELECTED[slot.type] ?? ''} ${blockedReason ? 'ring-2 ring-danger' : ''}`
          : blocked
            ? 'day-off border-line bg-paper text-muted'
            : 'border-line bg-surface hover:border-brand'
      }`}
    >
      <span className="flex justify-between gap-2">
        <span className="font-semibold">{sessionGroupName(slot)}</span>
        <span className="tabular-nums text-muted">
          {slot.day.slice(0, 3)} {slot.startTime}–{slot.endTime}
        </span>
      </span>
      <span className="block text-xs text-muted">
        {blockedReason ? <span className="font-semibold text-danger">{blockedReason}</span> : `Room ${slot.room}`}
      </span>
    </button>
  );
}
