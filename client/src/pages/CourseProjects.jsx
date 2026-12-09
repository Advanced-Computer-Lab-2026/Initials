import { useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader, initialsOf } from '../components/ui'
import './CourseProjects.css'

const endpoint = '/course-projects'
const inlineFeedback = { feedback: false }
const deadlineText = value => new Date(value).toLocaleString(undefined, {
  dateStyle: 'medium', timeStyle: 'short',
})
function localDeadlineValue(value) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
const isFutureDeadline = value => value.getTime() > Date.now()
const courseText = (code, name, term) => [code, name, term].filter(Boolean).join(' · ')
const statusLabel = {
  open: 'Open', full: 'Full', closed: 'Closed',
  pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn',
}

function useProjectData(load, version) {
  const [result, setResult] = useState({})
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ data, load })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error, load })
    })
    return () => controller.abort()
  }, [load, version])
  return result.load === load ? result : {}
}

const loadProjects = async signal => (await api.get(endpoint, { signal })).data.projects

function ProjectStatus({ project }) {
  const status = project.finalizedAt ? 'finalized' : project.recruiting ? 'open' : 'finalizing'
  return <span className={'project-status project-status-' + status}>
    <Icon name={status === 'finalized' ? 'check' : status === 'open' ? 'users' : 'clock'} />
    {status === 'finalized' ? 'Teams finalized' : status === 'open' ? 'Team formation open' : 'Finalizing teams'}
  </span>
}

function ProjectFacts({ project }) {
  return <dl className="project-facts">
    <div className="project-fact-size">
      <Icon name="users" />
      <div><dt>Team size</dt><dd>{project.teamSize} {project.teamSize === 1 ? 'student' : 'students'}</dd></div>
    </div>
    <div className="project-fact-deadline">
      <Icon name="clock" />
      <div><dt>Formation deadline</dt><dd><time dateTime={project.formationDeadline}>
        {deadlineText(project.formationDeadline)}
      </time></dd></div>
    </div>
  </dl>
}

export function InstructorCourseProject({ course, project, projectsReady, onSave }) {
  const dialog = useRef(null)
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState('')
  const canEdit = course.isCurrentTerm && project?.recruiting
  const canCreate = course.isCurrentTerm && projectsReady && !project

  async function saveProject(event) {
    event.preventDefault()
    if (!canEdit && !canCreate) return
    const values = new FormData(event.currentTarget)
    const deadline = new Date(values.get('deadline'))
    setSuccess('')
    if (!isFutureDeadline(deadline)) {
      setError('Choose a team formation deadline in the future.')
      return
    }
    if (deadline < new Date(course.termStart) || deadline > new Date(course.termEnd)) {
      setError('Choose a deadline between the semester start and end.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const fields = {
        title: values.get('title'),
        teamSize: Number(values.get('size')),
        formationDeadline: deadline.toISOString(),
      }
      const { data } = project
        ? await api.patch(endpoint + '/' + project.id, fields, inlineFeedback)
        : await api.post(endpoint, { courseOfferingId: course.offeringId, ...fields }, inlineFeedback)
      onSave(data.project)
      setSuccess(data.project.title + (project ? ' was updated.' : ' was created.'))
      dialog.current?.close()
    } catch (requestError) {
      setError(requestError)
    } finally {
      setBusy(false)
    }
  }

  function openForm() {
    setError(null)
    setSuccess('')
    dialog.current.querySelector('form').reset()
    dialog.current.showModal()
  }

  return <section className="course-project-inline" aria-label={course.courseCode + ' project'}>
    {success && <Notice tone="success">{success}</Notice>}
    <div className="course-project-row">
      <div className="course-project-label">
        <Icon name="records" />
        <div>
          <h3>{project?.title || 'Course project'}</h3>
          {project ? <ProjectFacts project={project} />
            : !course.isCurrentTerm && <small>Project setup is available in the current semester.</small>}
        </div>
      </div>
      <div className="project-actions">
        {project && <ProjectStatus project={project} />}
        {course.isCurrentTerm && (canEdit
          ? <button type="button" className="btn btn-secondary btn-sm" onClick={openForm}>Edit project</button>
          : !project && <button type="button" className="btn btn-secondary btn-sm"
            disabled={!canCreate} onClick={openForm}>Add project</button>)}
      </div>
    </div>
    <dialog ref={dialog} className="course-project-dialog" aria-labelledby={titleId}
      onCancel={event => { if (busy) event.preventDefault() }}>
    <form className="course-project-form" onSubmit={saveProject}>
      <header>
        <h2 id={titleId}>{project ? 'Edit project' : 'Add project'}</h2>
        <p>{courseText(course.courseCode, course.courseName, course.term)}</p>
      </header>
      {error && <ErrorNotice error={error} title={project ? 'Could not save the project' : 'Could not create the project'} />}
      <fieldset disabled={busy} className="project-fields">
        <div className="course-project-inputs">
          <label>Project title<input name="title" maxLength={120} defaultValue={project?.title} required /></label>
          <label>Students per team<input name="size" type="number" min={1} step={1} defaultValue={project?.teamSize} required /></label>
          <label className="course-project-deadline">Team formation deadline<input name="deadline" type="datetime-local"
            min={localDeadlineValue(course.termStart)} max={localDeadlineValue(course.termEnd)}
            defaultValue={localDeadlineValue(project?.formationDeadline)} required />
            <small>{course.termStart && course.termEnd
              ? new Date(course.termStart).toLocaleDateString() + ' to ' + new Date(course.termEnd).toLocaleDateString() + ' · '
              : ''}{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
          </label>
        </div>
        <div className="project-actions">
          <button className="btn btn-primary" type="submit">
            {busy ? 'Saving…' : project ? 'Save changes' : 'Create project'}
          </button>
          <button className="btn btn-secondary" type="button" onClick={() => dialog.current.close()}>Cancel</button>
        </div>
      </fieldset>
    </form>
    </dialog>
  </section>
}

function TeamMembers({ members }) {
  const students = members.filter(Boolean)
  const hasEmail = students.some(member => member.email)
  return <div className="project-members" role="region" aria-label="Team member details" tabIndex={0}>
    <table>
      <thead><tr><th scope="col">Name</th><th scope="col">Student ID</th>
        {hasEmail && <th scope="col">GUC email</th>}</tr></thead>
      <tbody>{students.map(member => <tr key={member.id}>
        <th scope="row"><div className="project-actions">{member.fullName}
          {member.randomlyAssigned && <Badge tone="neutral">Randomly assigned</Badge>}
        </div></th>
        <td>{member.studentId}</td>
        {hasEmail && <td>{member.email && <a href={'mailto:' + member.email}>{member.email}</a>}</td>}
      </tr>)}</tbody>
    </table>
  </div>
}

function TeamForm({ data, busy, post }) {
  const [selected, setSelected] = useState([])
  const [query, setQuery] = useState('')
  const classmates = data.classmates
  const members = classmates.filter(person => selected.includes(person.id))
  const eligibleMembers = members.filter(person => !person.alreadyOnTeam)
  const hasUnavailableMember = members.length !== eligibleMembers.length
  const places = data.project.teamSize - eligibleMembers.length - 1
  const matches = query.trim() ? classmates.filter(person =>
    !selected.includes(person.id)
    && [person.fullName, person.studentId].some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))
  ).slice(0, 8) : []

  return <form className="project-course-section" onSubmit={event => {
    event.preventDefault()
    if (!hasUnavailableMember) post(eligibleMembers.map(person => person.id))
  }}>
    <div className="project-heading">
      <h2>Form a team</h2>
      <Badge tone="neutral">{eligibleMembers.length + 1}/{data.project.teamSize} members</Badge>
    </div>
    <p>Your team includes you. Add any classmates who have already agreed to join.</p>
    <fieldset disabled={busy} className="project-fields">
      {data.project.teamSize > 1 && <label>Add an existing teammate
        <input type="search" placeholder="Name or student ID" value={query}
          onChange={event => setQuery(event.target.value)} />
      </label>}
      {query.trim() && (matches.length ? <ul className="project-list">
        {matches.map(person => <li key={person.id}>
          <span>{person.fullName} · {person.studentId}</span>
          {person.alreadyOnTeam ? <Badge tone="neutral">Already in a team</Badge>
            : <button type="button" className="btn btn-secondary btn-sm" disabled={places === 0} onClick={() => {
            setSelected(previous => [...previous, person.id])
            setQuery('')
          }} aria-label={'Add ' + person.fullName}>Add</button>}
        </li>)}
      </ul> : <p role="status">No classmates in this course match your search.</p>)}
      {members.length > 0 && <ul className="project-list" aria-label="Selected teammates">
        {members.map(person => <li key={person.id}>
          <div><span>{person.fullName} · {person.studentId}</span>
            {person.alreadyOnTeam && <p>Already in a team. Remove this classmate to continue.</p>}
          </div>
          <button type="button" className="btn btn-secondary btn-sm"
            onClick={() => setSelected(previous => previous.filter(id => id !== person.id))}
            aria-label={'Remove ' + person.fullName}>Remove</button>
        </li>)}
      </ul>}
      <div className="project-actions">
        <button type="submit" className="btn btn-primary" disabled={hasUnavailableMember}>{places ? 'Post offer' : 'Create team'}</button>
        <span>{places} {places === 1 ? 'place' : 'places'} left</span>
      </div>
    </fieldset>
  </form>
}

function StudentProject({ projectId }) {
  const { user } = useAuth()
  const [tab, setTab] = useState('team')
  const [version, setVersion] = useState(0)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [applyTo, setApplyTo] = useState(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [success, setSuccess] = useState('')
  const url = endpoint + '/' + projectId
  const refresh = () => setVersion(value => value + 1)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await api.get(url, { signal: controller.signal })
        if (!controller.signal.aborted) setData(response.data)
      } catch (requestError) {
        if (!controller.signal.aborted) setError(requestError)
      }
    }
    void load()
    const poll = setInterval(load, 30_000)
    return () => { controller.abort(); clearInterval(poll) }
  }, [url, version])

  async function change(request, message) {
    setBusy(true)
    setError(null)
    setSuccess('')
    try {
      await request()
      setSuccess(message)
      setApplyTo(null)
      setConfirmLeave(false)
      refresh()
    } catch (requestError) {
      setError(requestError)
      refresh()
    } finally {
      setBusy(false)
    }
  }

  function retry() { setError(null); refresh() }
  if (!data) return error ? <ErrorNotice error={error} onRetry={retry} /> : <Loading label="Loading your project…" />
  const { project, myTeam, offers, myApplications, incomingApplications } = data
  const canBrowse = project.recruiting && !myTeam
  const activeTab = tab === 'browse' && !canBrowse ? 'team' : tab
  const teamUrl = myTeam && url + '/teams/' + myTeam.id
  const canManageOffer = project.recruiting && myTeam?.placesLeft > 0 && myTeam.ownerId === (user.id || user._id)
  const offerAction = myTeam?.status === 'open' ? 'close' : 'reopen'
  const isOwner = myTeam?.ownerId === (user.id || user._id)
  const incomingByStudent = new Map(incomingApplications.map(application =>
    [application.applicant?.id || application.id, application]))
  return <>
    <section className="project-course-section project-information" aria-label="Project information">
      <div className="project-heading"><h2>{project.title}</h2><ProjectStatus project={project} /></div>
      <ProjectFacts project={project} />
    </section>
    <nav className="project-tabs" aria-label="Project views">
      {[['team', 'Team'], ...(canBrowse ? [['browse', 'Browse offers']] : []), ['applications', 'Applications']].map(([id, label]) =>
        <button key={id} type="button" className="project-tab" aria-pressed={activeTab === id}
          onClick={() => { setTab(id); setApplyTo(null) }}>{label}</button>
      )}
    </nav>
    {error && <ErrorNotice error={error} onRetry={retry} />}
    {success && <Notice tone="success">{success}</Notice>}
    {activeTab === 'team' && (myTeam ? <section className="project-course-section">
      <div className="project-heading">
        <h2>Team members</h2>
        {!project.finalizedAt && <Badge tone={myTeam.status === 'full' ? 'success' : 'neutral'}>{statusLabel[myTeam.status]}</Badge>}
      </div>
      <TeamMembers members={myTeam.members} />
      {myTeam.status === 'open' && <p>{myTeam.placesLeft} {myTeam.placesLeft === 1 ? 'place' : 'places'} left</p>}
      {project.recruiting && <div className="project-actions">
        {canManageOffer && <button className="btn btn-secondary" type="button" disabled={busy}
          onClick={() => change(() => api.patch(teamUrl + '/' + offerAction, {}, inlineFeedback),
            offerAction === 'close' ? 'Offer closed.' : 'Offer reopened.')}>
          {offerAction === 'close' ? 'Close offer' : 'Reopen offer'}
        </button>}
        {!confirmLeave && <button className="btn btn-secondary" type="button" disabled={busy}
          onClick={() => setConfirmLeave(true)}>Leave team</button>}
      </div>}
      {project.recruiting && confirmLeave && <div className="project-fields">
        <p>{isOwner && (myTeam.members.length === 1
          ? 'Leaving will remove this team. '
          : 'The next teammate on the roster will become the owner. ')}
          You can join another team before the deadline.</p>
        <div className="project-actions">
          <button className="btn btn-primary" type="button" disabled={busy}
            onClick={() => change(() => api.delete(teamUrl + '/membership', inlineFeedback), 'You left the team.')}>Confirm leave</button>
          <button className="btn btn-secondary" type="button" disabled={busy}
            onClick={() => setConfirmLeave(false)}>Cancel</button>
        </div>
      </div>}
    </section> : project.recruiting ? <TeamForm data={data} busy={busy} post={teammateIds =>
      change(() => api.post(url + '/teams', { teammateIds }, inlineFeedback), 'Your team was created.')
    } /> : <EmptyState title={project.finalizedAt ? 'No team assigned' : 'Team assignment is in progress'}>
      {project.finalizedAt ? 'Check with your instructor about your project team.' : 'Check back here for your team roster.'}
    </EmptyState>)}
    {activeTab === 'browse' && (offers.length ? <div className="project-offers">{offers.map(offer => <section className="panel project-panel" key={offer.id}>
      <div className="project-heading"><h2>{offer.members.find(member => member?.id === offer.ownerId)?.fullName || 'Project'}’s team</h2>
        <Badge tone="success">{offer.placesLeft} {offer.placesLeft === 1 ? 'place' : 'places'} left</Badge></div>
      <TeamMembers members={offer.members} />
      {offer.canApply ? applyTo === offer.id ? <div className="project-fields">
        <label>Your GUC email<input readOnly value={data.myEmail} /></label>
        <div className="project-actions">
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() =>
            change(() => api.post(url + '/teams/' + offer.id + '/applications', {}, inlineFeedback), 'Application sent.')
          }>Send application</button>
          <button className="btn btn-secondary" type="button" onClick={() => setApplyTo(null)}>Cancel</button>
        </div>
      </div> : <button className="btn btn-primary" type="button" disabled={busy} onClick={() => setApplyTo(offer.id)}>Apply</button>
        : <Badge tone="neutral">{statusLabel[myApplications.findLast(application => application.teamId === offer.id)?.status] || 'Applied'}</Badge>}
    </section>)}</div> : <EmptyState title="No open offers">
      You can form a team from the Team view.
    </EmptyState>)}
    {activeTab === 'applications' && <div className={'project-course-section project-application-panel' + (isOwner ? ' project-application-columns' : '')}>
      {isOwner && <section className="project-application-section">
        <h2>Incoming applications</h2>
        {!incomingApplications.length ? <p>No incoming applications.</p>
          : <ul className="project-application-list">{[...incomingByStudent.values()].map(application => {
            const name = application.applicant?.fullName || 'Student'
            return <li key={application.id}>
              <div className="project-application-person">
                <span className="project-application-initials" aria-hidden="true">{initialsOf(name)}</span>
                <div className="project-application-identity">
                  <strong>{name}</strong>
                  {application.applicant?.studentId && <span>Student ID {application.applicant.studentId}</span>}
                </div>
              </div>
              {application.canDecide ? <div className="project-actions">{['accepted', 'rejected'].map(status =>
                <button className={'btn btn-sm ' + (status === 'accepted' ? 'btn-primary' : 'btn-secondary')}
                  type="button" key={status} disabled={busy} onClick={() =>
                    change(() => api.patch(teamUrl + '/applications/' + application.id, { status }, inlineFeedback), 'Application ' + status + '.')
                  }>{status === 'accepted' ? 'Accept' : 'Reject'}</button>
              )}</div> : <Badge tone={application.status === 'accepted' ? 'success' : 'neutral'}>{statusLabel[application.status]}</Badge>}
            </li>
          })}</ul>}
      </section>}
      <section className="project-application-section">
        <h2>My applications</h2>
        {myTeam && <div className="project-application-team-status">
          <Icon name="users" />
          <div><strong>Already on a team</strong><p>You can see your teammates in the Team tab.</p></div>
        </div>}
        {!myApplications.length ? (!myTeam && <p>No applications sent.</p>)
          : <ul className="project-application-list">{myApplications.map((application, index) => {
            const offer = offers.find(item => item.id === application.teamId)
            const owner = offer?.members.find(member => member?.id === offer.ownerId)
            return <li key={application.id}>
              <strong>{owner ? owner.fullName + '’s team' : 'Application ' + (index + 1)}</strong>
              <div className="project-actions">
                <Badge tone={application.status === 'accepted' ? 'success' : 'neutral'}>{statusLabel[application.status]}</Badge>
                {project.recruiting && application.status === 'pending' && <button className="btn btn-secondary btn-sm"
                  type="button" disabled={busy} onClick={() => change(() => api.patch(
                    url + '/teams/' + application.teamId + '/applications/' + application.id + '/withdraw',
                    {}, inlineFeedback), 'Application withdrawn.')}>Withdraw</button>}
              </div>
            </li>
          })}</ul>}
      </section>
    </div>}
  </>
}

function StudentProjects() {
  const [params, setParams] = useSearchParams()
  const [version, setVersion] = useState(0)
  const { data, error } = useProjectData(loadProjects, version)
  const courses = [...new Map((data || []).filter(project => project.courseOffering)
    .map(project => [project.courseOffering._id, project.courseOffering])).values()]
  const selectedCourse = courses.find(offering => offering._id === params.get('course')) || courses[0]
  const courseId = selectedCourse?._id
  const projects = data?.filter(project => project.courseOffering?._id === courseId) || []
  const project = projects.find(item => item.id === params.get('project')) || projects[0]
  return <>
    <PageHeader title="Course projects" />
    {error ? <ErrorNotice error={error} title="Could not load your projects" onRetry={() => setVersion(value => value + 1)} />
      : !data ? <Loading label="Loading your projects…" />
      : !courses.length ? <EmptyState title="No course projects yet">Projects appear here when an instructor creates one for a course you are enrolled in.</EmptyState>
      : <>
        <div className="project-selectors">
          <label>Course<select value={courseId} onChange={event => setParams({ course: event.target.value })}>
            {courses.map(({ _id, course, term }) => <option key={_id} value={_id}>
              {courseText(course?.courseCode, course?.name, term && [term.season, term.academicYear].join(' '))}
            </option>)}
          </select></label>
          {projects.length > 1 && <label>Project
            <select value={project.id} onChange={event => setParams({ course: courseId, project: event.target.value })}>
              {projects.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>}
        </div>
        {project && <article className="project-course-content">
          <StudentProject key={project.id} projectId={project.id} />
        </article>}
      </>}
  </>
}

export default function CourseProjects() {
  return <div className="page project-page"><StudentProjects /></div>
}
