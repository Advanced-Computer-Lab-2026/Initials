import { useEffect, useRef, useState } from 'react'

// What a plain text box reports: every keystroke counts, and an emptied box means "no value".
const readText = (input) => ({ kind: 'apply', value: input.value })

// An <input> for a value that also lives in the address bar (a search or a filter).
//
// It keeps what the person types in its own state. If the box were tied straight to the address instead, it would
// lose what was just typed: the router updates the address a moment later, and until then React puts the box back
// to the old value after every keystroke. A date box is hit hardest, because a half-typed date reports an empty value.
//
// `read` turns the box into a decision (see readDateBox in dateInput.js): apply a value, clear it, or wait.
// Only 'apply' and 'clear' call `onCommit`, so the address never sees a half-finished entry.
// `delay` (milliseconds, off by default) waits for a pause in typing before an 'apply' goes through, so a search
// does not fire on every keystroke. Pressing Enter sends it at once, and emptying the box clears it at once.
// When the value is changed from outside (Reset, a removed chip, the back button), the box follows it, and a
// pending delayed apply is dropped. The address repeating back what the box just sent is recognised and ignored,
// so it never overwrites typing.
export default function DraftInput({ value, onCommit, read = readText, delay = 0, onKeyDown, ...inputProps }) {
  const [draft, setDraft] = useState(value)
  const [lastValue, setLastValue] = useState(value)
  const [committed, setCommitted] = useState(value)
  const timer = useRef(null)
  const latest = useRef({ draft, committed, onCommit })

  // The newest values, for a delayed apply, which runs long after the render that scheduled it.
  useEffect(() => { latest.current = { draft, committed, onCommit } })
  useEffect(() => () => clearTimeout(timer.current), [])

  if (value !== lastValue) {
    setLastValue(value)
    if (value !== committed) {
      setCommitted(value)
      setDraft(value)
    }
  }

  function commit(next) {
    if (next === latest.current.committed) return
    latest.current.committed = next
    setCommitted(next)
    latest.current.onCommit(next)
  }

  function handleChange(event) {
    const typed = event.target.value
    setDraft(typed)
    latest.current.draft = typed
    clearTimeout(timer.current)

    const decision = read(event.target)
    if (decision.kind === 'wait') return
    const next = decision.kind === 'clear' ? '' : decision.value
    if (delay > 0 && next !== '') {
      // Dropped if the box was changed from outside, or typed in again, before the pause ends.
      timer.current = setTimeout(() => { if (latest.current.draft === typed) commit(next) }, delay)
    } else {
      commit(next)
    }
  }

  function handleKeyDown(event) {
    onKeyDown?.(event)
    if (delay > 0 && event.key === 'Enter') {
      clearTimeout(timer.current)
      const decision = read(event.target)
      if (decision.kind === 'apply') commit(decision.value)
    }
  }

  return <input {...inputProps} value={draft} onChange={handleChange} onKeyDown={handleKeyDown} />
}
