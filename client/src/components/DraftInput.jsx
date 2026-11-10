import { useState } from 'react'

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
// When the value is changed from outside (Reset, a removed chip, the back button), the box follows it.
// The address repeating back what the box just sent is recognised and ignored, so it never overwrites typing.
export default function DraftInput({ value, onCommit, read = readText, ...inputProps }) {
  const [draft, setDraft] = useState(value)
  const [lastValue, setLastValue] = useState(value)
  const [committed, setCommitted] = useState(value)

  if (value !== lastValue) {
    setLastValue(value)
    if (value !== committed) {
      setCommitted(value)
      setDraft(value)
    }
  }

  function handleChange(event) {
    setDraft(event.target.value)
    const decision = read(event.target)
    if (decision.kind === 'wait') return
    const next = decision.kind === 'clear' ? '' : decision.value
    if (next === committed) return
    setCommitted(next)
    onCommit(next)
  }

  return <input {...inputProps} value={draft} onChange={handleChange} />
}
