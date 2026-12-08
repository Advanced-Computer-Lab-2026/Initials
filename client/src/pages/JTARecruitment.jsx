import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import './JTARecruitment.css'

const root = '/jta'
const feedback = { feedback: false }
const labText = lab => [lab.day, [lab.startTime, lab.endTime].filter(Boolean).join(' – '), lab.room]
  .filter(Boolean).join(' · ')
const courseTitle = offer => [offer.courseOffering?.course?.courseCode, offer.courseOffering?.course?.name]
  .filter(Boolean).join(' · ') || 'Course offering'
const deadlineText = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const gradeText = grade => grade == null ? 'Unavailable' : String(grade)
const labels = { open: 'Open', filled: 'Filled', closed: 'Closed', pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected' }
const tones = { open: 'success', accepted: 'success', pending: 'warning', rejected: 'danger' }

function useQuery(path) {
  const [result, setResult] = useState({})
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion(previous => previous + 1), [])
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api.get(path, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ path, version, data })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ path, version, error })
    })
    return () => controller.abort()
  }, [path, version])
  return { ...(result.path === path && result.version === version ? result : {}), reload }
}

function Status({ status }) {
  return <Badge tone={tones[status] || 'neutral'}>{labels[status]}</Badge>
}

function Lab({ lab }) {
  return <span className="jta-lab-label">
    <strong>Lab {lab.groupNumber}</strong>
    <span>{labText(lab)}</span>
    {lab.remaining != null && <small>{lab.remaining} of {lab.vacancies} vacancies left</small>}
  </span>
}

function OfferList({ query, selectedId, onSelect, staff }) {
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading JTA offers…" />
  if (!query.data.offers.length) return <EmptyState title={staff ? 'No published offers yet' : 'No open JTA offers'} />
  return <ul className="jta-list">
    {query.data.offers.map(offer => <li key={offer.id}>
      <button type="button" className="jta-offer-button" aria-pressed={offer.id === selectedId}
        onClick={() => onSelect(offer.id)}>
        <span><strong>{courseTitle(offer)}</strong>
          <small>{offer.labs.length} {offer.labs.length === 1 ? 'lab' : 'labs'}
            {offer.deadline && ' · Apply by ' + deadlineText(offer.deadline)}</small>
        </span>
        <Status status={offer.status} />
      </button>
    </li>)}
  </ul>
}

function PublishOffer({ courseId, onPublished }) {
  const query = useQuery(courseId ? root + '/course-offerings/' + courseId + '/labs' : null)
  const [selected, setSelected] = useState([])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function publish(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const picked = query.data.labs.filter(lab => selected.includes(lab._id))
    if (!picked.length) return
    const localDeadline = fields.get('deadline')
    const deadline = localDeadline ? new Date(localDeadline) : null
    if (deadline && !(deadline.getTime() > Date.now())) {
      setError('Choose an application deadline in the future.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const labs = picked.map(lab => {
        const vacancies = fields.get('vacancies-' + lab._id)
        return vacancies ? { slotId: lab._id, vacancies: Number(vacancies) } : { slotId: lab._id }
      })
      const { data } = await api.post(root + '/offers', {
        courseOfferingId: courseId, labs, ...(deadline && { deadline: deadline.toISOString() }),
      }, feedback)
      form.reset()
      setSelected([])
      onPublished(data.offer)
    } catch (requestError) {
      setError(requestError)
    } finally {
      setBusy(false)
    }
  }

  if (!courseId) return null
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading lab slots…" />
  if (!query.data.labs.length) return <EmptyState boxed={false} title="No lab slots for this course" />
  return <form className="jta-stack" onSubmit={publish}>
    {error && <ErrorNotice error={error} title="Could not publish the offer" />}
    <fieldset disabled={busy} className="jta-stack">
      <legend>Select labs to recruit for</legend>
      <ul className="jta-list">
        {query.data.labs.map(lab => {
          const checked = selected.includes(lab._id)
          return <li key={lab._id} className="jta-lab-row">
            <label className="jta-checkbox"><input type="checkbox" checked={checked}
              onChange={event => {
                const enabled = event.target.checked
                setSelected(ids => enabled ? [...ids, lab._id] : ids.filter(id => id !== lab._id))
              }} /><Lab lab={lab} /></label>
            {checked && <label className="jta-field jta-vacancies">Vacancies (optional)
              <input name={'vacancies-' + lab._id} type="number" min={1} step={1} /></label>}
          </li>
        })}
      </ul>
      <label className="jta-field">Application deadline (optional)
        <input name="deadline" type="datetime-local" />
        <small>{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
      </label>
      <button className="btn btn-primary" type="submit" disabled={!selected.length}>
        {busy ? 'Publishing…' : 'Publish offer'}
      </button>
    </fieldset>
  </form>
}

function Applicant({ application, labs, onDecision }) {
  const [chosen, setChosen] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { applicant } = application
  const requested = labs.filter(lab => application.selectedLabSlotIds.includes(lab._id))
  const accepted = labs.filter(lab => application.acceptedLabSlotIds.includes(lab._id))
  const eligible = chosen.filter(id => requested.some(lab => lab._id === id && lab.remaining !== 0))

  async function decide(status) {
    setBusy(true)
    setError(null)
    try {
      await api.patch(root + '/applications/' + application.id, {
        status, acceptedLabSlotIds: status === 'accepted' ? eligible : [],
      }, feedback)
      onDecision(status)
    } catch (requestError) {
      setError(requestError)
    } finally {
      setBusy(false)
    }
  }

  return <li className="jta-applicant jta-stack">
    <div className="jta-heading">
      <h3>{applicant?.fullName || 'Student'}</h3>
      <Status status={application.status} />
    </div>
    <dl className="jta-meta">
      <div><dt>Student ID</dt><dd>{applicant?.studentId || 'Unavailable'}</dd></div>
      <div><dt>GUC email</dt><dd>{applicant?.email || 'Unavailable'}</dd></div>
      <div><dt>Previous grade</dt><dd>{gradeText(applicant?.previousGrade)}</dd></div>
    </dl>
    {error && <ErrorNotice error={error} title="Could not save the decision" />}
    {application.status === 'pending' ? <fieldset className="jta-stack" disabled={busy}>
      <legend>Choose requested labs to accept</legend>
      {!requested.length && <p className="jta-muted">The requested labs are no longer scheduled.</p>}
      {requested.map(lab => <label key={lab._id} className="jta-checkbox">
        <input type="checkbox" disabled={lab.remaining === 0} checked={eligible.includes(lab._id)}
          onChange={event => {
            const checked = event.target.checked
            setChosen(ids => checked ? [...ids, lab._id] : ids.filter(id => id !== lab._id))
          }} />
        <Lab lab={lab} />
      </label>)}
      <div className="jta-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!eligible.length} onClick={() => decide('accepted')}>Accept selected labs</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => decide('rejected')}>Reject application</button>
      </div>
    </fieldset> : <ApplicationLabs requested={requested} accepted={accepted} status={application.status} />}
  </li>
}

function ApplicationLabs({ requested, accepted, status }) {
  return <div className="jta-stack">
    {requested.length > 0 && <div><strong>Requested labs</strong>
      <ul className="jta-label-list">{requested.map(lab => <li key={lab._id}><Lab lab={lab} /></li>)}</ul>
    </div>}
    {status === 'accepted' && <div><strong>Assigned labs</strong>
      <ul className="jta-label-list">{accepted.map(lab => <li key={lab._id}><Lab lab={lab} /></li>)}</ul>
    </div>}
  </div>
}

function ReviewOffer({ offerId, onUpdate }) {
  const query = useQuery(root + '/offers/' + offerId + '/applications')
  const [success, setSuccess] = useState('')
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading applications…" />
  const { offer, applications } = query.data
  return <section className="panel jta-panel jta-stack">
    <div className="jta-heading"><h2>{courseTitle(offer)} applications</h2><Status status={offer.status} /></div>
    <ul className="jta-label-list">{offer.labs.map(lab => <li key={lab._id}><Lab lab={lab} /></li>)}</ul>
    {success && <Notice tone="success">{success}</Notice>}
    {!applications.length ? <EmptyState boxed={false} title="No applications for this offer yet" />
      : <ul className="jta-list">{applications.map(application => <Applicant
        key={application.id} application={application} labs={offer.labs} onDecision={status => {
          setSuccess(status === 'accepted' ? 'Selected lab assignments saved.' : 'Application rejected.')
          query.reload()
          onUpdate()
        }} />)}</ul>}
  </section>
}

function PublishedOffer({ offerId }) {
  const query = useQuery(root + '/offers/' + offerId)
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading offer details" />
  const { offer } = query.data
  return <section className="panel jta-panel jta-stack">
    <div className="jta-heading"><h2>{courseTitle(offer)}</h2><Status status={offer.status} /></div>
    {offer.deadline && <p>Apply by {deadlineText(offer.deadline)}</p>}
    <ul className="jta-label-list">{offer.labs.map(lab => <li key={lab._id}><Lab lab={lab} /></li>)}</ul>
  </section>
}

function StaffRecruitment({ isInstructor }) {
  const courses = useQuery(isInstructor ? '/teaching/me' : null)
  const offers = useQuery(root + '/offers')
  const [params, setParams] = useSearchParams()
  const selectedCourse = courses.data?.courses.find(course => course.offeringId === params.get('course'))
    || courses.data?.courses[0]
  const courseId = selectedCourse?.offeringId || ''
  const offerId = params.get('offer')
  const [success, setSuccess] = useState('')
  return <>
    <div className={isInstructor ? 'jta-columns' : 'jta-stack'}>
      {isInstructor && <section className="panel jta-panel jta-stack">
        <h2>Publish a JTA offer</h2>
        {success && <Notice tone="success">{success}</Notice>}
        {courses.error ? <ErrorNotice error={courses.error} onRetry={courses.reload} />
          : !courses.data ? <Loading label="Loading your courses…" />
          : !courseId ? <EmptyState boxed={false} title="No assigned course offerings" />
          : <>
            <label className="jta-field">Course offering
              <select value={courseId} onChange={event => {
                setSuccess('')
                setParams({ course: event.target.value })
              }}>
                {courses.data.courses.map(course => <option key={course.offeringId} value={course.offeringId}>
                  {[course.courseCode, course.courseName, course.term].filter(Boolean).join(' · ')}
                </option>)}
              </select>
            </label>
            <PublishOffer key={courseId} courseId={courseId} onPublished={offer => {
              setSuccess('JTA offer published.')
              offers.reload()
              setParams({ course: courseId, offer: offer.id })
            }} />
          </>}
      </section>}
      <section className="panel jta-panel jta-stack">
        <h2>{isInstructor ? 'Published offers' : 'Offers to review'}</h2>
        <OfferList staff query={offers} selectedId={offerId} onSelect={id => setParams({ ...(courseId && { course: courseId }), offer: id })} />
      </section>
    </div>
    {offerId && (isInstructor ? <PublishedOffer key={offerId} offerId={offerId} />
      : <ReviewOffer key={offerId} offerId={offerId} onUpdate={offers.reload} />)}
  </>
}

function ApplyToOffer({ offerId, onApplied }) {
  const query = useQuery(root + '/offers/' + offerId)
  const [selected, setSelected] = useState([])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading offer details…" />
  const { offer, profile, application } = query.data
  const available = selected.filter(id => offer.labs.some(lab => lab._id === id && lab.remaining !== 0))
  async function apply(event) {
    event.preventDefault()
    if (!available.length) return
    setBusy(true)
    setError(null)
    try {
      await api.post(root + '/offers/' + offerId + '/applications', { selectedLabSlotIds: available }, feedback)
      onApplied()
    } catch (requestError) {
      setError(requestError)
    } finally {
      setBusy(false)
    }
  }
  return <section className="panel jta-panel jta-stack">
    <div className="jta-heading"><h2>{courseTitle(offer)}</h2><Status status={offer.status} /></div>
    {application ? <div className="jta-stack">
      <Notice><span>Application status </span><Status status={application.status} /></Notice>
      <ApplicationLabs status={application.status}
        requested={offer.labs.filter(lab => application.selectedLabSlotIds.includes(lab._id))}
        accepted={offer.labs.filter(lab => application.acceptedLabSlotIds.includes(lab._id))} />
    </div> : <form onSubmit={apply} className="jta-stack">
      {error && <ErrorNotice error={error} title="Could not send the application" />}
      <fieldset disabled={busy} className="jta-stack">
        <legend>Your application details</legend>
        <div className="jta-fields">
          <label className="jta-field">Student ID<input readOnly value={profile?.studentId || ''} /></label>
          <label className="jta-field">GUC email<input readOnly value={profile?.email || ''} /></label>
          <label className="jta-field">Previous grade<input readOnly value={gradeText(profile?.previousGrade)} /></label>
        </div>
      </fieldset>
      <fieldset disabled={busy} className="jta-stack">
        <legend>Select labs you want to teach</legend>
        {offer.labs.map(lab => <label key={lab._id} className="jta-checkbox">
          <input type="checkbox" disabled={lab.remaining === 0} checked={available.includes(lab._id)}
            onChange={event => {
              const checked = event.target.checked
              setSelected(ids => checked ? [...ids, lab._id] : ids.filter(id => id !== lab._id))
            }} />
          <Lab lab={lab} />
        </label>)}
        <button className="btn btn-primary" type="submit" disabled={!available.length}>
          {busy ? 'Sending…' : 'Send application'}
        </button>
      </fieldset>
    </form>}
  </section>
}

function StudentRecruitment() {
  const [params, setParams] = useSearchParams()
  const showingApplications = params.get('view') === 'applications'
  const offerId = params.get('offer')
  const offers = useQuery(showingApplications ? null : root + '/offers')
  const applications = useQuery(showingApplications ? root + '/applications/mine' : null)
  const [success, setSuccess] = useState('')
  return <>
    <nav className="jta-actions" aria-label="JTA recruitment views">
      <button className="btn btn-secondary" type="button" aria-pressed={!showingApplications}
        onClick={() => { setSuccess(''); setParams({}) }}>Browse offers</button>
      <button className="btn btn-secondary" type="button" aria-pressed={showingApplications}
        onClick={() => setParams({ view: 'applications' })}>My applications</button>
    </nav>
    {success && <Notice tone="success">{success}</Notice>}
    {showingApplications ? <section className="panel jta-panel jta-stack">
      <h2>My applications</h2>
      {applications.error ? <ErrorNotice error={applications.error} onRetry={applications.reload} />
        : !applications.data ? <Loading label="Loading your applications…" />
        : !applications.data.applications.length ? <EmptyState boxed={false} title="No applications yet" />
        : <ul className="jta-list">{applications.data.applications.map(application => <li key={application.id} className="jta-applicant jta-stack">
          <div className="jta-heading"><h3>{courseTitle(application.offer)}</h3><Status status={application.status} /></div>
          <ApplicationLabs status={application.status}
            requested={application.offer.labs.filter(lab => application.selectedLabSlotIds.includes(lab._id))}
            accepted={application.offer.labs.filter(lab => application.acceptedLabSlotIds.includes(lab._id))} />
        </li>)}</ul>}
    </section> : <div className={offerId ? 'jta-columns' : 'jta-stack'}>
      <section className="panel jta-panel jta-stack">
        <h2>Open offers</h2>
        <OfferList query={offers} selectedId={offerId} onSelect={id => setParams({ offer: id })} />
      </section>
      {offerId && <ApplyToOffer key={offerId} offerId={offerId} onApplied={() => {
        setSuccess('Application sent.')
        setParams({ view: 'applications' })
      }} />}
    </div>}
  </>
}

export default function JTARecruitment() {
  const { user } = useAuth()
  return <div className="page jta-page jta-stack">
    <PageHeader title="JTA recruitment" />
    {user.role === 'student' ? <StudentRecruitment /> : <StaffRecruitment isInstructor={user.role === 'dr'} />}
  </div>
}
