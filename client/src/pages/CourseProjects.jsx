import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import { Badge, EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import './CourseProjects.css'

const endpoint = '/course-projects'
const inlineFeedback = { feedback: false }
const deadlineText = value => new Date(value).toLocaleString(undefined, {
  dateStyle: 'medium', timeStyle: 'short',
})
const courseText = (code, name, term) => [code, name, term].filter(Boolean).join(' · ')
const statusLabel = {
  open: 'Open', full: 'Full', closed: 'Closed',
  pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected',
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
const loadTeaching = async signal => (await api.get('/teaching/me', { signal })).data.courses

function ProjectStatus({ project }) {
  return <Badge tone={project.recruiting ? 'success' : 'neutral'}>
    {project.finalizedAt ? 'Teams finalized' : project.recruiting ? 'Team formation open' : 'Finalizing teams'}
  </Badge>
}

function InstructorProjects() {
  const [params, setParams] = useSearchParams()
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState('')
  const teaching = useProjectData(loadTeaching, version)
  const projects = useProjectData(loadProjects, version)
  const courseId = teaching.data?.find(course => course.offeringId === params.get('course'))?.offeringId
    || teaching.data?.[0]?.offeringId || ''
  const visibleProjects = projects.data?.filter(project => project.courseOffering?._id === courseId)
  const refresh = () => setVersion(value => value + 1)

  async function createProject(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const deadline = new Date(values.get('deadline'))
    setSuccess('')
    if (!Number.isFinite(deadline.getTime()) || deadline <= new Date()) {
      setError('Choose a team formation deadline in the future.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { data } = await api.post(endpoint, {
        courseOfferingId: courseId,
        title: values.get('title'),
        teamSize: Number(values.get('size')),
        formationDeadline: deadline.toISOString(),
      }, inlineFeedback)
      form.reset()
      setSuccess(data.project.title + ' was created.')
      refresh()
    } catch (requestError) {
      setError(requestError)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageHeader title="Course projects" />
    {teaching.error ? <ErrorNotice error={teaching.error} title="Could not load your courses" onRetry={refresh} />
      : !teaching.data ? <Loading label="Loading your courses…" />
      : !teaching.data.length ? <EmptyState title="No assigned courses">Projects can be created for courses you teach.</EmptyState>
      : <div className="project-layout">
        <form className="panel project-panel" onSubmit={createProject}>
          <h2>Create a project</h2>
          {error && <ErrorNotice error={error} title="Could not create the project" />}
          {success && <Notice tone="success">{success}</Notice>}
          <fieldset disabled={busy} className="project-fields">
            <label>Course offering
              <select value={courseId} onChange={event => setParams({ course: event.target.value })}>
                {teaching.data.map(course => <option key={course.offeringId} value={course.offeringId}>
                  {courseText(course.courseCode, course.courseName, course.term)}
                </option>)}
              </select>
            </label>
            <label>Project title<input name="title" maxLength={120} required /></label>
            <label>Students per team<input name="size" type="number" min={1} step={1} required /></label>
            <label>Team formation deadline<input name="deadline" type="datetime-local" required />
              <small>{Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
            </label>
            <button className="btn btn-primary" type="submit">{busy ? 'Creating…' : 'Create project'}</button>
          </fieldset>
        </form>
        <section className="panel project-panel" aria-label="Projects for the selected course">
          <h2>Projects for this course</h2>
          {projects.error ? <ErrorNotice error={projects.error} onRetry={refresh} />
            : !visibleProjects ? <Loading label="Loading projects…" />
            : !visibleProjects.length ? <EmptyState boxed={false} title="No projects for this course yet" />
            : <ul className="project-list">{visibleProjects.map(project => <li key={project.id}>
              <div><strong>{project.title}</strong><p>{project.teamSize} per team · {deadlineText(project.formationDeadline)}</p></div>
              <ProjectStatus project={project} />
            </li>)}</ul>}
        </section>
      </div>}
  </>
}

function Roster({ members }) {
  return <ul className="project-list project-roster">{members.filter(Boolean).map(member => <li key={member.id}>
    <div><strong>{member.fullName}</strong><p>{member.studentId}</p></div>
    {member.email && <a href={'mailto:' + member.email}>{member.email}</a>}
  </li>)}</ul>
}

function TeamForm({ data, busy, post }) {
  const [selected, setSelected] = useState([])
  const [query, setQuery] = useState('')
  const available = data.availableTeammates
  const members = available.filter(person => selected.includes(person.id))
  const places = data.project.teamSize - members.length - 1
  const matches = query.trim() ? available.filter(person =>
    !selected.includes(person.id)
    && [person.fullName, person.studentId].some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))
  ).slice(0, 8) : []

  return <form className="panel project-panel" onSubmit={event => {
    event.preventDefault()
    post(members.map(person => person.id))
  }}>
    <div className="project-heading">
      <h2>Form a team</h2>
      <Badge tone="neutral">{members.length + 1}/{data.project.teamSize} members</Badge>
    </div>
    <p>Your team includes you. Add any classmates who have already agreed to join.</p>
    <fieldset disabled={busy} className="project-fields">
      {data.project.teamSize > 1 && <label>Find an existing teammate
        <input type="search" placeholder="Name or student ID" value={query}
          onChange={event => setQuery(event.target.value)} disabled={places === 0} />
      </label>}
      {query.trim() && places > 0 && (matches.length ? <ul className="project-list">
        {matches.map(person => <li key={person.id}>
          <span>{person.fullName} · {person.studentId}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
            setSelected(previous => [...previous, person.id])
            setQuery('')
          }} aria-label={'Add ' + person.fullName}>Add</button>
        </li>)}
      </ul> : <p>No available classmates match your search.</p>)}
      {members.length > 0 && <ul className="project-list" aria-label="Selected teammates">
        {members.map(person => <li key={person.id}>
          <span>{person.fullName} · {person.studentId}</span>
          <button type="button" className="btn btn-secondary btn-sm"
            onClick={() => setSelected(previous => previous.filter(id => id !== person.id))}
            aria-label={'Remove ' + person.fullName}>Remove</button>
        </li>)}
      </ul>}
      <div className="project-actions">
        <button type="submit" className="btn btn-primary">{places ? 'Post offer' : 'Create team'}</button>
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
  const teamUrl = myTeam && url + '/teams/' + myTeam.id
  return <>
    <section className="panel project-panel project-overview">
      <div className="project-heading"><h2>{project.title}</h2><ProjectStatus project={project} /></div>
      <dl><div><dt>Team size</dt><dd>{project.teamSize} students</dd></div>
        <div><dt>Formation deadline</dt><dd>{deadlineText(project.formationDeadline)}</dd></div></dl>
    </section>
    <nav className="project-tabs" aria-label="Project views">
      {[['team', 'My team'], ['browse', 'Browse offers'], ['applications', 'Applications']].map(([id, label]) =>
        <button key={id} type="button" className="btn btn-secondary" aria-pressed={tab === id}
          onClick={() => { setTab(id); setApplyTo(null) }}>{label}</button>
      )}
    </nav>
    {error && <ErrorNotice error={error} onRetry={retry} />}
    {success && <Notice tone="success">{success}</Notice>}
    {tab === 'team' && (myTeam ? <section className="panel project-panel">
      <div className="project-heading">
        <h2>Team roster</h2>
        <Badge tone={myTeam.status === 'full' ? 'success' : 'neutral'}>{statusLabel[myTeam.status]}</Badge>
      </div>
      <Roster members={myTeam.members} />
      {myTeam.status === 'open' && <p>{myTeam.placesLeft} {myTeam.placesLeft === 1 ? 'place' : 'places'} left</p>}
    </section> : project.recruiting ? <TeamForm data={data} busy={busy} post={teammateIds =>
      change(() => api.post(url + '/teams', { teammateIds }, inlineFeedback), 'Your team was created.')
    } /> : <EmptyState title={project.finalizedAt ? 'No team assigned' : 'Team assignment is in progress'}>
      {project.finalizedAt ? 'Check with your instructor about your project team.' : 'Check back here for your team roster.'}
    </EmptyState>)}
    {tab === 'browse' && (offers.length ? <div className="project-offers">{offers.map(offer => <section className="panel project-panel" key={offer.id}>
      <div className="project-heading"><h2>{offer.members.find(member => member?.id === offer.ownerId)?.fullName || 'Project'}’s team</h2>
        <Badge tone="success">{offer.placesLeft} {offer.placesLeft === 1 ? 'place' : 'places'} left</Badge></div>
      <Roster members={offer.members} />
      {offer.canApply ? applyTo === offer.id ? <div className="project-fields">
        <label>Your GUC email<input readOnly value={data.myEmail} /></label>
        <div className="project-actions">
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() =>
            change(() => api.post(url + '/teams/' + offer.id + '/applications', {}, inlineFeedback), 'Application sent.')
          }>Send application</button>
          <button className="btn btn-secondary" type="button" onClick={() => setApplyTo(null)}>Cancel</button>
        </div>
      </div> : <button className="btn btn-primary" type="button" disabled={busy} onClick={() => setApplyTo(offer.id)}>Apply</button>
        : <Badge tone="neutral">{statusLabel[myApplications.find(application => application.teamId === offer.id)?.status] || 'Applied'}</Badge>}
    </section>)}</div> : <EmptyState title={myTeam ? 'You already have a team' : 'No open offers'}>
      {myTeam ? 'Open My team to see your roster.' : project.recruiting ? 'You can form a team while recruiting is open.' : 'Team formation has ended.'}
    </EmptyState>)}
    {tab === 'applications' && <div className="project-layout">
      <section className="panel project-panel">
        <h2>Incoming applications</h2>
        {!incomingApplications.length ? <EmptyState boxed={false} title="No incoming applications" />
          : <ul className="project-list">{incomingApplications.map(application => <li key={application.id}>
            <div><strong>{application.applicant?.fullName || 'Student'}</strong><p>{application.applicant?.studentId}</p></div>
            {application.canDecide ? <div className="project-actions">{['accepted', 'rejected'].map(status =>
              <button className={'btn btn-sm ' + (status === 'accepted' ? 'btn-primary' : 'btn-secondary')}
                type="button" key={status} disabled={busy} onClick={() =>
                  change(() => api.patch(teamUrl + '/applications/' + application.id, { status }, inlineFeedback), 'Application ' + status + '.')
                }>{status === 'accepted' ? 'Accept' : 'Reject'}</button>
            )}</div> : <Badge tone="neutral">{statusLabel[application.status]}</Badge>}
          </li>)}</ul>}
        {myTeam?.status === 'open' && myTeam.ownerId === (user.id || user._id) && <button className="btn btn-secondary"
          type="button" disabled={busy} onClick={() => change(() => api.patch(teamUrl + '/close', {}, inlineFeedback), 'Offer closed.')}>Close offer</button>}
      </section>
      <section className="panel project-panel">
        <h2>My applications</h2>
        {!myApplications.length ? <EmptyState boxed={false} title="No applications sent" />
          : <ul className="project-list">{myApplications.map((application, index) => {
            const offer = offers.find(item => item.id === application.teamId)
            const owner = offer?.members.find(member => member?.id === offer.ownerId)
            return <li key={application.id}>
              <strong>{owner ? owner.fullName + '’s team' : 'Application ' + (index + 1)}</strong>
              <Badge tone={application.status === 'accepted' ? 'success' : 'neutral'}>{statusLabel[application.status]}</Badge>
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
  const courseId = courses.find(offering => offering._id === params.get('course'))?._id || courses[0]?._id
  const projects = data?.filter(project => project.courseOffering?._id === courseId) || []
  const project = projects.find(item => item.id === params.get('project')) || projects[0]
  return <>
    <PageHeader title="My team" />
    {error ? <ErrorNotice error={error} title="Could not load your projects" onRetry={() => setVersion(value => value + 1)} />
      : !data ? <Loading label="Loading your projects…" />
      : !project ? <EmptyState title="No course projects yet">Projects appear here when an instructor creates one for a course you are enrolled in.</EmptyState>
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
        <StudentProject key={project.id} projectId={project.id} />
      </>}
  </>
}

export default function CourseProjects() {
  const { user } = useAuth()
  return <div className="page project-page">
    {user.role === 'dr' ? <InstructorProjects /> : <StudentProjects />}
  </div>
}
