import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'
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

function OfferList({ query, selectedId, onSelect }) {
  if (query.error) return <ErrorNotice error={query.error} onRetry={query.reload} />
  if (!query.data) return <Loading label="Loading JTA offers…" />
  if (!query.data.offers.length) return <EmptyState title="No open JTA offers" />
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
  return <dl className="jta-meta jta-deadlines">
    <div><dt><Icon name="calendar" /> Application deadline</dt><dd>{offer.deadline
      ? <time dateTime={offer.deadline}>{deadlineText(offer.deadline)}</time> : 'Unavailable'}</dd></div>
    <div><dt><Icon name="clock" /> TA decision deadline</dt><dd>{offer.reviewDeadline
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

function Applicant({ application, lab, onDecision, canReview }) {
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

  const status = application.acceptedLabSlotIds.includes(lab._id) ? 'accepted'
    : application.rejectedLabSlotIds.includes(lab._id) ? 'rejected' : 'pending'
  return <tr>
    <th scope="row">
      {applicant?.fullName || 'Student'}
      <small>{applicant?.studentId || 'ID unavailable'}</small>
    </th>
    <td>{applicant?.email || 'Unavailable'}</td>
    <td>{gradeText(applicant?.previousGrade)}</td>
    <td>{application.previousExperience ? <>
      <div>{application.previousExperience.course}</div>
      <small>Supervisor: {application.previousExperience.supervisor}</small>
    </> : <span className="jta-muted">None reported</span>}</td>
    <td>
      {status === 'pending' && canReview ? <div className="jta-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || lab.isFull}
          onClick={() => decide('accepted', lab._id)} aria-label={'Accept ' + (applicant?.fullName || 'student') + ' for Lab ' + lab.groupNumber}>Accept</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy}
          onClick={() => decide('rejected', lab._id)} aria-label={'Reject ' + (applicant?.fullName || 'student') + ' for Lab ' + lab.groupNumber}>Reject</button>
      </div> : <Status status={status} />}
      {error && <ErrorNotice error={error} title="Could not save the lab decision" />}
    </td>
  </tr>
}

function LabSchedule({ labs, application }) {
  return <div className="jta-schedule" tabIndex={0} role="region" aria-label={application ? 'Requested labs and decisions' : 'Offered lab schedule'}>
    <table className="jta-table">
      <thead><tr><th scope="col">Lab</th><th scope="col">Day</th><th scope="col">Time</th><th scope="col">Room</th>
        {application && <th scope="col">Decision</th>}</tr></thead>
      <tbody>{labs.map(lab => <tr key={lab._id}>
        <th scope="row"><span className="jta-lab-label">Lab {lab.groupNumber}{!application && lab.isFull && <Badge tone="neutral">Filled</Badge>}</span></th>
        <td>{lab.day}</td>
        <td className="jta-schedule-time">{lab.startTime} – {lab.endTime}</td>
        <td>{lab.room}</td>
        {application && <td><Status status={application.acceptedLabSlotIds.includes(lab._id) ? 'accepted'
          : application.rejectedLabSlotIds.includes(lab._id) ? 'rejected' : 'pending'} /></td>}
      </tr>)}</tbody>
    </table>
  </div>
}

function ApplicationLabs({ labs, application }) {
  const requested = labs.filter(lab => application.selectedLabSlotIds.includes(lab._id))
  if (!requested.length) return <p className="jta-muted">The requested labs are no longer scheduled.</p>
  return <LabSchedule labs={requested} application={application} />
}

function ReviewOffer({ offerId }) {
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
  return <section className="panel jta-panel jta-stack jta-review">
    <div className="jta-heading"><h2>{courseTitle(offer)}</h2><Status status={offer.status} /></div>
    <OfferDeadlines offer={offer} />
    {!offer.canReview && <Notice>{offer.status === 'closed' ? 'The TA decision deadline has passed.'
      : offer.deadline && offer.reviewDeadline ? 'Decisions open after ' + deadlineText(offer.deadline) + '.'
      : 'The instructor needs to set both deadlines.'}</Notice>}
    {success && <Notice tone="success">{success}</Notice>}
    <div className="jta-review-heading"><h3>Applicants by lab</h3></div>
    {offer.labs.map(lab => {
      const applicants = applications.filter(application => application.selectedLabSlotIds.includes(lab._id))
      return <section className="jta-review-lab" key={lab._id} aria-label={'Lab ' + lab.groupNumber + ', ' + labText(lab)}>
        <div className="jta-review-lab-header">
          <Lab lab={lab} />
          <small>{applicants.length} {applicants.length === 1 ? 'applicant' : 'applicants'}</small>
        </div>
        {applicants.length ? <div className="jta-review-scroll" tabIndex={0} role="region" aria-label={'Applicants for Lab ' + lab.groupNumber}>
          <table className="jta-table jta-review-table">
            <thead><tr><th scope="col">Student / ID</th><th scope="col">GUC email</th>
              <th scope="col">Previous grade</th><th scope="col">Previous JTA experience</th><th scope="col">Decision</th></tr></thead>
            <tbody>{applicants.map(application => <Applicant key={application.id} application={application}
              lab={lab} canReview={offer.canReview} onDecision={status => {
                setSuccess(status === 'accepted' ? 'Lab assignment saved.' : 'Lab request rejected.')
                query.reload()
              }} />)}</tbody>
          </table>
        </div> : null}
      </section>
    })}
  </section>
}

function PublishedOffer({ offer }) {
  return <section className="panel jta-panel jta-stack">
    <div className="jta-heading"><h2>{courseTitle(offer)}</h2><Status status={offer.status} /></div>
    <OfferDeadlines offer={offer} />
    <h3>Offered labs</h3>
    <LabSchedule labs={offer.labs} />
  </section>
}

function TARecruitment() {
  const offers = useQuery(root + '/offers')
  const [params, setParams] = useSearchParams()
  const availableOffers = offers.data?.offers || []
  const requestedOfferId = params.get('offer')
  const selectedOffer = availableOffers.find(offer => offer.id === requestedOfferId)
    || availableOffers.find(offer => offer.canReview)
    || availableOffers[0]
  const offerId = selectedOffer?.id
  return <div className="jta-stack">
    <section className="panel jta-panel jta-stack">
      {offers.error ? <ErrorNotice error={offers.error} onRetry={offers.reload} />
        : !offers.data ? <Loading label="Loading offers…" />
        : !availableOffers.length ? <EmptyState boxed={false} title="No offers to review">
          Offers appear here when an instructor publishes one for a lab you teach.
        </EmptyState>
        : <label className="jta-field jta-review-select">Offer to review
          <select value={offerId} onChange={event => setParams({ offer: event.target.value })}>
            {availableOffers.map(offer => <option key={offer.id} value={offer.id}>{courseTitle(offer)}</option>)}
          </select>
        </label>}
    </section>
    {offerId && <ReviewOffer key={offerId} offerId={offerId} />}
  </div>

}

function InstructorRecruitment() {
  const courses = useQuery('/teaching/me')
  const offers = useQuery(root + '/offers')
  const [params, setParams] = useSearchParams()
  const [success, setSuccess] = useState('')
  const currentCourses = (courses.data?.courses || []).filter(course => course.isCurrentTerm)
  const linkedOffer = offers.data?.offers.find(offer => offer.id === params.get('offer'))
  const requestedCourse = params.get('course') || linkedOffer?.courseOffering?._id
  const selectedCourse = currentCourses.find(course => course.offeringId === requestedCourse) || currentCourses[0]
  const courseId = selectedCourse?.offeringId
  const existingOffer = offers.data?.offers.find(offer => offer.courseOffering?._id === courseId)

  return <>
    <section className="panel jta-panel jta-stack">
      {courses.error ? <ErrorNotice error={courses.error} onRetry={courses.reload} />
        : !courses.data ? <Loading label="Loading your courses" />
        : !courseId ? <EmptyState boxed={false} title="No assigned courses in the current semester" />
        : <label className="jta-field jta-review-select">Course offering
          <select value={courseId} onChange={event => {
            setSuccess('')
            setParams({ course: event.target.value })
          }}>
            {currentCourses.map(course => <option key={course.offeringId} value={course.offeringId}>
              {[course.courseCode, course.courseName, course.term].filter(Boolean).join(' / ')}
            </option>)}
          </select>
        </label>}
    </section>
    {success && <Notice tone="success">{success}</Notice>}
    {courseId && (offers.error ? <ErrorNotice error={offers.error} onRetry={offers.reload} />
      : !offers.data ? <Loading label="Loading the course offer" />
      : existingOffer ? <PublishedOffer offer={existingOffer} />
      : <section className="panel jta-panel jta-stack">
        <h2>Publish a JTA offer</h2>
        <PublishOffer key={courseId} courseId={courseId} onPublished={() => {
          setSuccess('JTA offer published.')
          offers.reload()
        }} />
      </section>)}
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
    {showingApplications ? <section className="jta-stack" aria-label="My applications">
      {applications.error ? <ErrorNotice error={applications.error} onRetry={applications.reload} />
        : !applications.data ? <Loading label="Loading your applications" />
        : !applications.data.applications.length ? <EmptyState title="No applications yet" />
        : applications.data.applications.map(application => {
          const { course, term } = application.offer.courseOffering || {}
          return <article key={application.id} className="panel jta-panel jta-stack">
            <header className="jta-application-course">
              <h2>{course?.name || courseTitle(application.offer)}</h2>
              <p>
                {course?.courseCode && <strong>{course.courseCode}</strong>}
                {term?.season && <span>{[term.season, term.academicYear].filter(Boolean).join(' ')}</span>}
              </p>
            </header>
            <OfferDeadlines offer={application.offer} />
            <h3>Requested labs</h3>
            <ApplicationLabs labs={application.offer.labs} application={application} />
          </article>
        })}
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
    {user.role === 'student' ? <StudentRecruitment /> : user.role === 'dr' ? <InstructorRecruitment /> : <TARecruitment />}
  </div>
}
