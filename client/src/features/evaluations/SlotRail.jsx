import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { groupByDay, rangeLabel } from './cairoFormat'
import './SlotRail.css'

// What each slot state is called and which colour (tone) it uses.
export const STUDENT_STATUSES = {
  free: { label: 'Free for everyone', tone: 'free' },
  busy: { label: 'Someone is busy', tone: 'busy' },
  taken: { label: 'Taken', tone: 'taken' },
  yours: { label: 'Your booking', tone: 'yours' },
}

export const STAFF_STATUSES = {
  booked: { label: 'Booked', tone: 'yours' },
  open: { label: 'Open', tone: 'free' },
  past: { label: 'Past, not booked', tone: 'busy' },
  closed: { label: 'Closed', tone: 'taken' },
}

export function SlotLegend({ statuses, counts = {} }) {
  return (
    <ul className="slot-legend" aria-label="Slot colours">
      {Object.entries(statuses).map(([key, { label, tone }]) => (
        <li key={key} data-tone={tone}><span className="slot-legend-dot" aria-hidden="true" />{label}{counts[key] != null && <strong>{counts[key]}</strong>}</li>
      ))}
    </ul>
  )
}

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// A vertical list of slots grouped by day, with the selected slot shown as a light tab
// that slides to it and opens into the detail panel on the right.
// `slots` must be sorted by start; each needs _id, start, end, room and status.
export default function SlotRail({ slots, selectedId, onSelect, statuses = STUDENT_STATUSES, label = 'Evaluation slots', children }) {
  const listRef = useRef(null)
  const [tab, setTab] = useState(null)
  const days = useMemo(() => groupByDay(slots), [slots])

  const measure = useCallback((scroll) => {
    const list = listRef.current
    const item = list?.querySelector(`[data-slot-id="${CSS.escape(String(selectedId))}"]`)
    if (!item) { setTab(null); return }
    // Slide only from an existing position; the first time it just appears.
    setTab((previous) => ({ y: item.offsetTop, h: item.offsetHeight, animate: Boolean(previous) }))
    if (!scroll) return
    // Keep the selected slot (and its day heading) visible inside the rail, without scrolling the page.
    const top = item.offsetTop - 40
    const bottom = item.offsetTop + item.offsetHeight + 24
    if (top < list.scrollTop) list.scrollTo({ top, behavior: reduceMotion() ? 'auto' : 'smooth' })
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTo({ top: bottom - list.clientHeight, behavior: reduceMotion() ? 'auto' : 'smooth' })
    if (list.contains(document.activeElement) && document.activeElement !== item) item.focus({ preventScroll: true })
  }, [selectedId])

  useLayoutEffect(() => { measure(true) }, [measure, slots])

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !listRef.current) return undefined
    const observer = new ResizeObserver(() => measure(false))
    observer.observe(listRef.current)
    return () => observer.disconnect()
  }, [measure])

  function onKeyDown(event) {
    const index = slots.findIndex((slot) => String(slot._id) === String(selectedId))
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: slots.length - 1 }[event.key]
    if (next == null || slots.length === 0) return
    event.preventDefault()
    onSelect(slots[Math.min(Math.max(next, 0), slots.length - 1)]._id)
  }

  return (
    <div className="slot-rail">
      {/* The side column carries the dark background so it reaches the bottom of a tall detail panel. */}
      <div className="slot-rail-side">
      <div className="slot-rail-list" ref={listRef} role="listbox" aria-label={label} onKeyDown={onKeyDown}>
        {tab && <span className="slot-rail-tab" data-animate={tab.animate || undefined} style={{ '--tab-y': `${tab.y}px`, '--tab-h': `${tab.h}px` }} aria-hidden="true" />}
        {days.map((day) => (
          <div key={day.key} className="slot-rail-day" role="group" aria-label={day.label}>
            <p className="slot-rail-day-label" aria-hidden="true">{day.label}</p>
            {day.slots.map((slot) => {
              const selected = String(slot._id) === String(selectedId)
              const state = statuses[slot.status] || { label: slot.status, tone: 'busy' }
              return (
                <button key={slot._id} type="button" role="option" aria-selected={selected} tabIndex={selected || (!selectedId && slot === slots[0]) ? 0 : -1}
                  className="slot-rail-item" data-slot-id={slot._id} data-tone={state.tone}
                  aria-label={`${day.label}, ${rangeLabel(slot.start, slot.end)}, room ${slot.room}, ${state.label}`}
                  onClick={() => onSelect(slot._id)}>
                  <span className="slot-rail-dot" aria-hidden="true" />
                  <span className="slot-rail-time">{rangeLabel(slot.start, slot.end)}</span>
                  <span className="slot-rail-room">{slot.room}</span>
                </button>
              )
            })}
          </div>
        ))}
      </div>
      </div>
      <div className="slot-rail-detail" aria-live="polite">
        <div key={selectedId || 'none'} className="slot-rail-detail-inner">{children}</div>
      </div>
    </div>
  )
}
