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
const labels = { draft: 'Deadlines required', open: 'Applications open', filled: 'Filled', review: 'TA decisions open', closed: 'Decisions closed', pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected' }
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
    {lab.isFull && <Badge tone="neutral">Filled</Badge>}
  </span>
}

function OfferList({ query, selectedId, onSelect, staff }) {
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading JTA offers…" />
  if (!query.data.offers.length) return <EmptyState title={staff ? 'No published offers yet' : 'No open JTA offers'} />
  return <ul className="jta-list jta-offer-list">
    {query.data.offers.map(offer => <li key={offer.id}>
      <button type="button" className="jta-offer-button" aria-pressed={offer.id === selectedId}
        onClick={() => onSelect(offer.id)}>
        <span><strong>{courseTitle(offer)}</strong>
          <small>{offer.labs.length} {offer.labs.length === 1 ? 'lab' : 'labs'}
            {offer.deadline && ' · Apply by ' + deadlineText(offer.deadline)}</small>
          <small>{offer.labs.slice(0, 2).map(labText).join(' / ')}</small>
          {offer.reviewDeadline && <small>TA decisions by {deadlineText(offer.reviewDeadline)}</small>}
        </span>
        <Status status={offer.status} />
      </button>
    </li>)}
  </ul>
}

function OfferDeadlines({ offer }) {
  return <dl className="jta-meta">
    <div><dt>Application deadline</dt><dd>{offer.deadline
      ? <time dateTime={offer.deadline}>{deadlineText(offer.deadline)}</time> : 'Unavailable'}</dd></div>
    <div><dt>TA decision deadline</dt><dd>{offer.reviewDeadline
      ? <time dateTime={offer.reviewDeadline}>{deadlineText(offer.reviewDeadline)}</time> : 'Unavailable'}</dd></div>
  </dl>
}

function PublishOffer({ courseId, onPublished }) {
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function publish(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const deadline = new Date(fields.get('deadline'))
    const reviewDeadline = new Date(fields.get('reviewDeadline'))
    if (!(deadline.getTime() > Date.now())) {
      setError('Choose an application deadline in the future.')
      return
    }
    if (!(reviewDeadline > deadline)) {
      setError('Choose a TA decision deadline after the application deadline.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { data } = await api.post(root + '/offers', {
        courseOfferingId: courseId, deadline: deadline.toISOString(), reviewDeadline: reviewDeadline.toISOString(),
      }, feedback)
      form.reset()
      onPublished(data.offer)
    } catch (requestError) {
      setError(requestError)
    } finally {
      setBusy(false)
    }
  }

  return <form className="jta-stack" onSubmit={publish}>
    {error && <ErrorNotice error={error} title="Could not publish the offer" />}
    <fieldset disabled={busy} className="jta-stack">
      <p className="jta-muted">The offer includes all scheduled labs for this course.</p>
      <div className="jta-fields">
        <label className="jta-field">Application deadline
          <input name="deadline" type="datetime-local" required />
        </label>
        <label className="jta-field">TA decision deadline
          <input name="reviewDeadline" type="datetime-local" required />
        </label>
      </div>
      <small className="jta-muted">{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
      <button className="btn btn-primary" type="submit">{busy ? 'Publishing...' : 'Publish offer'}</button>
    </fieldset>
  </form>
}

function Applicant({ application, labs, onDecision, canReview }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { applicant } = application

  async function decide(status, labId) {
    setBusy(true)
    setError(null)
    try {
      await api.patch(root + '/applications/' + application.id, {
        status, labSlotIds: [labId],
      }, feedback)
      onDecision(status)
    } catch (requestError) {
      setError(requestError)
    } finally {
      setBusy(false)
    }
  }

  return <li className="jta-applicant jta-stack">
    <h3>{applicant?.fullName || 'Student'}</h3>
    <dl className="jta-meta">
      <div><dt>Student ID</dt><dd>{applicant?.studentId || 'Unavailable'}</dd></div>
      <div><dt>GUC email</dt><dd>{applicant?.email || 'Unavailable'}</dd></div>
      <div><dt>Previous grade</dt><dd>{gradeText(applicant?.previousGrade)}</dd></div>
      {application.previousExperience && <>
        <div><dt>Previous JTA course</dt><dd>{application.previousExperience.course}</dd></div>
        <div><dt>Previous JTA supervisor</dt><dd>{application.previousExperience.supervisor}</dd></div>
      </>}
    </dl>
    {error && <ErrorNotice error={error} title="Could not save the lab decision" />}
    <ApplicationLabs labs={labs} application={application} renderPending={canReview ? lab =>
      <div className="jta-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || lab.isFull}
          onClick={() => decide('accepted', lab._id)} aria-label={'Accept ' + labText(lab)}>Accept</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy}
          onClick={() => decide('rejected', lab._id)} aria-label={'Reject ' + labText(lab)}>Reject</button>
      </div> : undefined} />
  </li>
}

function ApplicationLabs({ labs, application, renderPending }) {
  const requested = labs.filter(lab => application.selectedLabSlotIds.includes(lab._id))
  if (!requested.length) return <p className="jta-muted">The requested labs are no longer scheduled.</p>
  return <ul className="jta-list jta-lab-list">{requested.map(lab => {
    const status = application.acceptedLabSlotIds.includes(lab._id) ? 'accepted'
      : application.rejectedLabSlotIds.includes(lab._id) ? 'rejected' : 'pending'
    return <li key={lab._id} className="jta-lab-row">
      <Lab lab={lab} />
      {status === 'pending' && renderPending ? renderPending(lab) : <Status status={status} />}
    </li>
  })}</ul>
}

function ReviewOffer({ offerId, onUpdate }) {
  const query = useQuery(root + '/offers/' + offerId + '/applications')
  const [success, setSuccess] = useState('')
  const { reload } = query
  const deadline = query.data?.offer.deadline
  const reviewDeadline = query.data?.offer.reviewDeadline
  useEffect(() => {
    const now = Date.now()
    const next = [deadline, reviewDeadline].map(value => new Date(value).getTime()).find(value => value > now)
    if (!next) return
    const delay = next - now
    if (delay <= 0 || delay > 2_147_483_647) return
    const timer = window.setTimeout(reload, delay + 250)
    return () => window.clearTimeout(timer)
  }, [deadline, reviewDeadline, reload])
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading applications…" />
  const { offer, applications } = query.data
  return <section className="panel jta-panel jta-stack">
    <div className="jta-heading"><h2>{courseTitle(offer)} applications</h2><Status status={offer.status} /></div>
    <ul className="jta-label-list">{offer.labs.map(lab => <li key={lab._id}><Lab lab={lab} /></li>)}</ul>
    <OfferDeadlines offer={offer} />
    {!offer.canReview && <Notice>{offer.status === 'closed' ? 'The TA decision deadline has passed.'
      : offer.deadline && offer.reviewDeadline ? 'Decisions open after ' + deadlineText(offer.deadline) + '.'
      : 'The instructor needs to set both deadlines.'}</Notice>}
    {success && <Notice tone="success">{success}</Notice>}
    {!applications.length ? <EmptyState boxed={false} title="No applications for this offer yet" />
      : <ul className="jta-list">{applications.map(application => <Applicant
        key={application.id} application={application} labs={offer.labs} canReview={offer.canReview} onDecision={status => {
          setSuccess(status === 'accepted' ? 'Selected lab assignments saved.' : 'Lab request rejected.')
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
    <OfferDeadlines offer={offer} />
    <ul className="jta-label-list">{offer.labs.map(lab => <li key={lab._id}><Lab lab={lab} /></li>)}</ul>
  </section>
}

function StaffRecruitment({ isInstructor }) {
  const courses = useQuery(isInstructor ? '/teaching/me' : null)
  const offers = useQuery(root + '/offers')
  const [params, setParams] = useSearchParams()
  const currentCourses = (courses.data?.courses || []).filter(course => course.isCurrentTerm)
  const selectedCourse = currentCourses.find(course => course.offeringId === params.get('course'))
    || currentCourses[0]
  const courseId = selectedCourse?.offeringId || ''
  const offerId = params.get('offer')
  const existingOffer = offers.data?.offers.find(offer => offer.courseOffering?._id === courseId)
  const [success, setSuccess] = useState('')
  return <>
    <div className={isInstructor ? 'jta-columns' : 'jta-stack'}>
      {isInstructor && <section className="panel jta-panel jta-stack">
        <h2>Publish a JTA offer</h2>
        {success && <Notice tone="success">{success}</Notice>}
        {courses.error ? <ErrorNotice error={courses.error} onRetry={courses.reload} />
          : !courses.data ? <Loading label="Loading your courses…" />
          : !courseId ? <EmptyState boxed={false} title="No assigned courses in the current semester" />
          : <>
            <label className="jta-field">Course offering
              <select value={courseId} onChange={event => {
                setSuccess('')
                setParams({ course: event.target.value })
              }}>
                {currentCourses.map(course => <option key={course.offeringId} value={course.offeringId}>
                  {[course.courseCode, course.courseName, course.term].filter(Boolean).join(' · ')}
                </option>)}
              </select>
            </label>
            {existingOffer ? <Notice>This course already has a JTA offer.</Notice>
              : offers.data && <PublishOffer key={courseId} courseId={courseId} onPublished={offer => {
                setSuccess('JTA offer published.')
                offers.reload()
                setParams({ course: courseId, offer: offer.id })
              }} />}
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
  const [wasJta, setWasJta] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading offer details…" />
  const { offer, profile, application } = query.data
  const available = selected.filter(id => offer.labs.some(lab => lab._id === id && !lab.isFull))
  async function apply(event) {
    event.preventDefault()
    if (!available.length) return
    const fields = new FormData(event.currentTarget)
    const previousExperience = wasJta ? {
      course: fields.get('previousCourse').trim(),
      supervisor: fields.get('previousSupervisor').trim(),
    } : undefined
    if (wasJta && (!previousExperience.course || !previousExperience.supervisor)) {
      setError('Enter your previous JTA course and supervisor, or clear the experience checkbox.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api.post(root + '/offers/' + offerId + '/applications', {
        selectedLabSlotIds: available, previousExperience,
      }, feedback)
      onApplied()
    } catch (requestError) {
      setError(requestError)
    } finally {
      setBusy(false)
    }
  }
  return <section className="panel jta-panel jta-stack">
    <div className="jta-heading"><h2>{courseTitle(offer)}</h2><Status status={offer.status} /></div>
    <OfferDeadlines offer={offer} />
    {application ? <div className="jta-stack">
      <ApplicationLabs labs={offer.labs} application={application} />
    </div> : offer.status !== 'open' ? <EmptyState boxed={false} title="This offer is closed to applications" />
      : <form onSubmit={apply} className="jta-stack">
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
          <input type="checkbox" disabled={lab.isFull} checked={available.includes(lab._id)}
            onChange={event => {
              const checked = event.target.checked
              setSelected(ids => checked ? [...ids, lab._id] : ids.filter(id => id !== lab._id))
            }} />
          <Lab lab={lab} />
        </label>)}
      </fieldset>
      <fieldset disabled={busy} className="jta-stack">
        <legend>Previous JTA experience (optional)</legend>
        <label className="jta-checkbox">
          <input type="checkbox" checked={wasJta} onChange={event => setWasJta(event.target.checked)} />
          I’ve worked as a JTA before
        </label>
        {wasJta && <div className="jta-fields">
          <label className="jta-field">Previous JTA course
            <input name="previousCourse" maxLength={120} required />
          </label>
          <label className="jta-field">Who supervised you?
            <input name="previousSupervisor" maxLength={120} required />
          </label>
        </div>}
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
          <h3>{courseTitle(application.offer)}</h3>
          <OfferDeadlines offer={application.offer} />
          <ApplicationLabs labs={application.offer.labs} application={application} />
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
