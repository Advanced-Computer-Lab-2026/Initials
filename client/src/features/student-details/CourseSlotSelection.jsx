import { useEffect, useRef, useState } from 'react'
import { API_BASE_URL, authHeader } from '../../api/axios'
import { Badge, ErrorNotice, Loading } from '../../components/ui'
import DataTable from '../../components/DataTable'
import Icon from '../../components/Icon'
import { focusError, readableError, readScheduleResponse } from './selectionFeedback'
import { slotAvailabilityMessage, slotsOverlap } from './slotSelectionFeedback'

const types = [['lecture', 'Lectures'], ['tutorial', 'Tutorials'], ['lab', 'Labs']]

export default function CourseSlotSelection({ studentId, termId, version, disabled, onSaved, selectionRequest, onReview, scheduleLockShown = false }) {
  const [courses, setCourses] = useState(null)
  const [offeringId, setOfferingId] = useState('')
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [replacing, setReplacing] = useState(null)
  const errorRef = useRef(null)
  const appliedRequest = useRef(null)

  useEffect(() => {
    let cancelled = false
    async function selectRequestedCourse() {
      await Promise.resolve()
      if (cancelled || !courses || !selectionRequest || appliedRequest.current === selectionRequest) return
      appliedRequest.current = selectionRequest
      if (!courses.some(course => course.id === selectionRequest.offeringId)) return
      setOfferingId(selectionRequest.offeringId)
      setReplacing(null)
      setSelected([])
      setMessage('')
      setError('')
    }
    selectRequestedCourse()
    return () => { cancelled = true }
  }, [courses, selectionRequest])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}/course-times?termId=${termId}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message || 'Could not load the saved courses.')
        if (controller.signal.aborted) return
        setCourses(body.courses)
        setOfferingId(current => body.courses.some(course => course.id === current) ? current : body.courses[0]?.id || '')
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
    }
    load()
    return () => controller.abort()
  }, [studentId, termId, version, reload])

  useEffect(() => {
    if (!offeringId) return
    const controller = new AbortController()
    async function load() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setData(null); setSelected([]); setError('')
      try {
        const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}/courses/${offeringId}/slots?termId=${termId}${replacing ? `&replacingSlotId=${replacing.id}` : ''}`, { headers: authHeader(), signal: controller.signal })
        const body = await readScheduleResponse(response)
        if (!response.ok) throw new Error(body.message || 'Could not load course times.')
        if (!controller.signal.aborted) setData(body)
      } catch (err) { if (!controller.signal.aborted) setError(readableError(err)) }
    }
    load()
    return () => controller.abort()
  }, [studentId, termId, offeringId, version, reload, replacing])

  async function assign(removingId = null) {
    setSaving(true); setError(''); setMessage('')
    try {
      const editingId = removingId || replacing?.id
      const response = await fetch(`${API_BASE_URL}/advising-drafts/${studentId}/courses/${offeringId}/slots${editingId ? `/${editingId}` : ''}`, { method: removingId ? 'DELETE' : replacing ? 'PUT' : 'POST', headers: { ...authHeader(), 'Content-Type': 'application/json' }, body: JSON.stringify({ termId, ...(removingId ? {} : replacing ? { replacementSlotId: selected[0] } : { slotIds: selected }) }) })
      const body = await readScheduleResponse(response)
      if (!response.ok) throw new Error(body.message || 'Could not assign course times.')
      setMessage(removingId ? 'Session removed. Seat released.' : replacing ? 'Session changed.' : 'Times assigned.')
      setSelected([])
      setReplacing(null)
      setReload(value => value + 1)
      onSaved(body.schedule)
    } catch (err) { setError(readableError(err)); focusError(errorRef) }
    finally { setSaving(false) }
  }

  const chosen = data?.slots.filter(slot => selected.includes(slot.id)) || []
  return <section className="draft-section course-times" aria-labelledby="course-times-title">
    <h3 id="course-times-title">Assign course times</h3>
    {error && <div ref={errorRef} tabIndex={-1}><ErrorNotice error={error} onRetry={() => { setError(''); setReload(value => value + 1) }} /></div>}
    {!courses && !error && <Loading label="Loading saved courses..." />}
    {courses?.length === 0 && <p className="field-hint">No courses in this draft.</p>}
    {courses?.length > 0 && <div className="stack">
      <label className="field course-times-picker"><span className="field-label">Course</span><select value={offeringId} disabled={saving || disabled} onChange={event => { setOfferingId(event.target.value); setReplacing(null); setData(null); setSelected([]); setMessage(''); setError('') }}>{courses.map(course => <option key={course.id} value={course.id}>{course.code} — {course.name}</option>)}</select></label>
      {!data && !error && <Loading label="Checking times and remaining seats..." />}
      {data && <>
        {replacing && <p className="selection-help" role="status">Replacing {replacing.type}: {replacing.day}, {replacing.startTime}–{replacing.endTime}.</p>}
        {data.blocked && !(scheduleLockShown && /reopen/i.test(data.blocked)) && <div className="course-times-locked" role="status">
          <Icon name="info" />
          <p>{data.blocked}</p>
          {onReview && /reopen/i.test(data.blocked) && <button type="button" className="btn btn-secondary btn-sm" onClick={onReview}>Review &amp; requests</button>}
        </div>}
        {disabled && <p className="selection-help">Unsaved course selections.</p>}
        {types.map(([type, label]) => {
          if (data.required[type] === 0) return null
          const slots = data.slots.filter(slot => slot.type === type)
          const assignedCount = slots.filter(slot => slot.selected).length
          const selectedCount = chosen.filter(slot => slot.type === type).length
          const availabilityMessage = replacing ? (replacing.type === type ? slotAvailabilityMessage(slots.filter(slot => !slot.selected), 1, chosen) : '') : slotAvailabilityMessage(slots, data.required[type], chosen)
          return <div key={type}><h4>{label} <Badge plain>{assignedCount + selectedCount - (replacing?.type === type && selectedCount ? 1 : 0)}/{data.required[type]} selected</Badge></h4>
            {availabilityMessage && <p className="selection-error" role="status">{availabilityMessage}</p>}
            {data.required[type] === 0 ? <p className="field-hint">No {type} sessions required.</p> : !slots.length ? <p className="field-hint">No {type} times are published. Contact the coordinator.</p> : <DataTable flush>
              <thead><tr><th scope="col">Choose</th><th scope="col">Day &amp; time</th><th scope="col">Group &amp; location</th><th scope="col">Instructor</th><th scope="col">Seats left</th><th scope="col">Actions</th></tr></thead>
              <tbody>{slots.map(slot => {
                const checked = slot.selected || selected.includes(slot.id)
                const clash = slot.conflict || (!replacing && chosen.some(other => other.id !== slot.id && slotsOverlap(slot, other)))
                const reason = slot.selected ? (slot.id === replacing?.id ? 'Being replaced' : 'Assigned') : slot.remainingCapacity === 0 ? 'Full' : clash ? 'Timetable clash' : !replacing && !checked && assignedCount + selectedCount >= data.required[type] ? 'Required sessions selected' : ''
                return <tr key={slot.id}><td><input type={replacing && !slot.selected ? 'radio' : 'checkbox'} name={replacing ? 'replacement-session' : undefined} aria-label={`${label}: ${slot.day} ${slot.startTime}, group ${slot.groupNumber}`} checked={checked} disabled={saving || disabled || !data.canEdit || slot.selected || (replacing && replacing.type !== type) || (!checked && Boolean(reason))} onChange={() => { setSelected(current => replacing ? [slot.id] : current.includes(slot.id) ? current.filter(id => id !== slot.id) : [...current, slot.id]); setMessage('') }} /><span className="cell-sub">{reason}</span></td>
                  <td>{slot.day}<span className="cell-sub">{slot.startTime}–{slot.endTime}</span>{slot.conflict && <span className="cell-sub">{slot.conflict}</span>}</td><td>Group {slot.groupNumber}<span className="cell-sub">{slot.room}</span></td><td>{slot.instructor || 'Not assigned'}</td><td>{slot.remainingCapacity}</td><td>{slot.selected && <div className="slot-row-actions"><button type="button" className="btn btn-secondary btn-sm" disabled={saving || disabled || !data.canEdit || Boolean(replacing)} onClick={() => { setReplacing(slot); setSelected([]); setMessage('') }} aria-label={`Change ${type} on ${slot.day} at ${slot.startTime}`}>Change</button><button type="button" className="btn btn-secondary btn-sm" disabled={saving || disabled || !data.canRemove || Boolean(replacing)} onClick={() => assign(slot.id)} aria-label={`Remove ${type} on ${slot.day} at ${slot.startTime}`}>Remove</button></div>}</td></tr>
              })}</tbody>
            </DataTable>}
          </div>
        })}
        <div className="slot-row-actions"><button type="button" className="btn btn-primary" disabled={saving || disabled || !data.canEdit || !selected.length} onClick={() => assign()}>{saving ? 'Saving...' : replacing ? 'Save replacement' : 'Assign selected times'}</button>{replacing && <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => { setReplacing(null); setSelected([]); setMessage('') }}>Cancel change</button>}</div>
        {message && <p className="course-times-feedback" role="status"><Icon name="check" />{message}</p>}
      </>}
    </div>}
  </section>
}
