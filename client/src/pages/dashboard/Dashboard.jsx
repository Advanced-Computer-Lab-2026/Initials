import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { navigationFor } from '../../navigation'
import Icon from '../../components/Icon'
import { Badge, ROLE_LABELS } from '../../components/ui'
import { statusLabel } from '../../components/extraHours/extraHoursFormat'
import {
  Agenda, DashPanel, Empty, Loadable, QueueList, ShortcutList, WeekStrip,
} from './widgets'
import { byTime, todayName, useLoad } from './data'
import './Dashboard.css'
import {
  loadAdminOverview, loadAdvisorOverview, loadCoordinatorQueues, loadCurrentTerm,
  loadStudentGraduation, loadStudentMoney, loadStudentWeek, loadTeaching, loadStudentAdvisor,
} from './loaders'

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const money = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function greeting(now) {
  const hour = now.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function DashboardHeader({ user }) {
  const term = useLoad(loadCurrentTerm)
  const [now] = useState(() => new Date())
  const firstName = user.fullName?.split(/\s+/)[0]
  return (
    <header className="dash-header">
      <div>
        <p className="dash-date">{dayFormat.format(now)}{term.status === 'ready' && term.data ? ` · ${term.data.name}` : ''}</p>
        <h1>{greeting(now)}{firstName ? `, ${firstName}` : ''}</h1>
      </div>
      {user.role === 'student' && user.studentType === 'Advising' && <StudentAdvisorRow />}
    </header>
  )
}

const pick = (groups, ...names) => groups.flatMap((group) => group.items).filter((item) => names.includes(item.name))

function CoordinatorDashboard({ groups }) {
  const result = useLoad(loadCoordinatorQueues)
  return (
    <div className="dashboard-columns">
      <div className="dashboard-column">
        <DashPanel index={0} title="Waiting for your decision">
          <Loadable result={result} rows={4}>
            {({ queues }) => (
              <>
                {queues.every((queue) => queue.count === 0 && !queue.failed) && (
                  <Empty title="You are up to date">Nothing is waiting for a decision right now.</Empty>
                )}
                <QueueList items={[...queues].sort((a, b) => b.count - a.count).map((queue) => ({ ...queue, waitingText: `${queue.count} waiting for review`, clearText: 'Nothing waiting' }))} />
              </>
            )}
          </Loadable>
        </DashPanel>
        <DashPanel index={2} title="Build the term’s schedule">
          <ShortcutList items={pick(groups, 'Groups and tutorials', 'Assign students', 'Slot-change requests')} />
        </DashPanel>
      </div>
      <div className="dashboard-column">
        <DashPanel index={1} title="Latest requests">
          <Loadable result={result} rows={5}>
            {({ recent }) => recent.length === 0
              ? <Empty icon="info" title="No new requests">New requests will appear here as advisors send them.</Empty>
              : (
                <ul className="activity-list">
                  {recent.map((item, index) => (
                    <li key={item.key} style={{ '--i': index }}>
                      <Link to={item.to} className="activity-row">
                        <span className="activity-type">{item.type}</span>
                        <span className="activity-who">{item.who?.fullName || item.who?.email || 'Student'}{item.detail ? <small>{item.detail}</small> : null}</span>
                        <time>{item.at ? shortDate.format(item.at) : ''}</time>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
          </Loadable>
        </DashPanel>
        <DashPanel index={3} title="People and payments">
          <ShortcutList items={pick(groups, 'Students', 'Advisors', 'Financial records')} />
        </DashPanel>
      </div>
    </div>
  )
}

function TeachingPanel({ result, index, className }) {
  return (
    <DashPanel index={index} className={`${className} teaching-height-panel`} title="Your teaching week" action={<Link className="btn btn-secondary btn-sm" to="/teaching">My courses</Link>}>
      <Loadable result={result} rows={2}>
        {({ courses, sessions }) => courses.length === 0
          ? <Empty icon="book" title="No courses yet">When a coordinator adds you to a course, its sessions will appear here.</Empty>
          : <WeekStrip sessions={sessions} to="/teaching" />}
      </Loadable>
    </DashPanel>
  )
}

function TodayTeachingPanel({ result, index, className }) {
  return (
    <DashPanel index={index} className={`${className} teaching-height-panel`} title="Today">
      <Loadable result={result} rows={3}>
        {({ sessions }) => <Agenda sessions={sessions.filter((session) => session.day === todayName()).sort(byTime)} emptyText="You have no sessions to teach today." />}
      </Loadable>
    </DashPanel>
  )
}

const STEP_LABEL = (student) => student.pendingRequestType || student.blockingStep || student.workflowStatus

function AdvisorPanels() {
  const result = useLoad(loadAdvisorOverview)
  return (
    <>
      <DashPanel index={2} className="span-7 advising-height-panel" title="Your advising students" action={<Link className="btn btn-secondary btn-sm" to="/advisor/students">See all</Link>}>
        <Loadable result={result} rows={4}>
          {({ students, studentsFailed }) => studentsFailed
            ? <Empty icon="alert" title="Students could not be loaded">Open Advising students to try again.</Empty>
            : students.length === 0
              ? <Empty icon="users" title="No students assigned yet">A coordinator assigns advising students to you.</Empty>
              : (
                <ul className="activity-list">
                  {students.slice(0, 3).map((student, index) => (
                    <li key={student._id} style={{ '--i': index }}>
                      <Link to="/advisor/students" className="activity-row">
                        <span className="activity-who">{student.fullName}<small>{student.studentId || student.email}</small></span>
                        {STEP_LABEL(student) ? <Badge tone="neutral">{STEP_LABEL(student)}</Badge> : <span />}
                        <Icon name="chevron-right" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
        </Loadable>
      </DashPanel>

      <DashPanel index={3} className="span-5 advising-height-panel" title="Your open work">
        <Loadable result={result} rows={2}>
          {({ drafts, draftsFailed, extraHours, extraHoursFailed }) => (
            <QueueList items={[
              { label: 'Graduation plan drafts', icon: 'calendar', to: '/advisor/graduation-plans', count: drafts.length, failed: draftsFailed, waitingText: 'Finish and submit to the coordinator', clearText: 'No drafts in progress' },
              { label: 'Extra-hours requests', icon: 'plus', to: '/advisor/extra-hours', count: extraHours.filter((request) => request.decision === 'Pending').length, failed: extraHoursFailed, waitingText: 'Waiting for the coordinator', clearText: 'None waiting for a decision' },
            ]} />
          )}
        </Loadable>
      </DashPanel>
    </>
  )
}

function StaffDashboard({ user }) {
  const teaching = useLoad(loadTeaching)
  return (
    <div className="dash-grid">
      <TeachingPanel result={teaching} index={0} className="span-8" />
      <TodayTeachingPanel result={teaching} index={1} className="span-4" />
      {user.role === 'ta' && user.inAdvisingSystem && <AdvisorPanels />}
    </div>
  )
}

function StudentDashboard({ user, groups }) {
  const userId = user.id || user._id
  const advising = user.studentType === 'Advising'
  const week = useLoad(loadStudentWeek, userId)
  const waitingForSchedule = week.status === 'ready' && week.data.availability !== 'available'

  return (
    <div className="dash-grid">
      <DashPanel index={0} className={`span-8 teaching-height-panel${waitingForSchedule ? ' student-schedule-empty-panel' : ''}`} title="Your week" action={!waitingForSchedule && <Link className="btn btn-secondary btn-sm" to="/student/schedule">Open schedule</Link>}>
        <Loadable result={week} rows={2}>
          {({ term, sessions, availability }) => !term
            ? <Empty icon="calendar" title="No current term">Your schedule appears once the term is set up.</Empty>
            : availability === 'not-ready'
              ? <Empty icon="calendar" title="Your schedule is being prepared">{advising ? 'Your advisor will share your timetable here when it is ready for review.' : 'Your timetable will appear here once it has been finalized.'}</Empty>
            : availability === 'not-assigned'
              ? <Empty icon="calendar" title="No schedule yet">{advising ? `Your advisor has not shared a schedule for ${term.name} yet.` : `Your coordinator has not assigned your timetable for ${term.name} yet.`}</Empty>
            : sessions.length === 0
              ? <Empty icon="calendar" title="No classes scheduled">Your assigned classes will appear here.</Empty>
              : <WeekStrip sessions={sessions} to="/student/schedule" />}
        </Loadable>
      </DashPanel>

      <DashPanel index={1} className={`span-4 teaching-height-panel${waitingForSchedule ? ' student-schedule-empty-panel' : ''}`} title="Today">
        <Loadable result={week} rows={3}>
          {({ sessions, availability }) => availability !== 'available'
            ? <Empty icon="clock" title="Awaiting your timetable">Today’s classes will appear once your schedule is available.</Empty>
            : <Agenda sessions={sessions.filter((session) => session.day === todayName()).sort(byTime)} emptyText="No classes scheduled today." />}
        </Loadable>
      </DashPanel>

      {advising ? <AdvisingStudentPanels userId={userId} /> : (
        <DashPanel index={2} className="span-12" title="Manage your classes">
          <ShortcutList items={pick(groups, 'Registered courses', 'Schedule swaps')} />
        </DashPanel>
      )}
    </div>
  )
}

function StudentAdvisorRow() {
  const result = useLoad(loadStudentAdvisor)
  return <section className="student-advisor-row" aria-label="My advisor">
    <span className="student-advisor-label">My advisor</span>
    {result.status === 'loading' ? <span className="muted" role="status">Loading advisor…</span>
      : result.status === 'error' ? <><span role="alert">Advisor details could not be loaded.</span><button type="button" className="btn btn-secondary btn-sm" onClick={result.retry}>Try again</button></>
        : result.data ? <><strong>{result.data.fullName}</strong>{result.data.email && <a href={`mailto:${result.data.email}`}>{result.data.email}</a>}</>
          : <span className="muted">No advisor assigned yet</span>}
  </section>
}

function AdvisingStudentPanels({ userId }) {
  const moneyResult = useLoad(loadStudentMoney)
  const graduation = useLoad(loadStudentGraduation, userId)
  return (
    <>
      <DashPanel index={2} className="span-6" title="Wallet and payments" action={<Link className="btn btn-secondary btn-sm" to="/wallet">Wallet</Link>}>
        <Loadable result={moneyResult} rows={2}>
          {({ balance, awaiting }) => (
            <div className="money-summary">
              <div className="money-balance">
                <span>Wallet balance</span>
                <strong>{balance == null ? '–' : money.format(balance)}</strong>
              </div>
              {awaiting && awaiting.length > 0 ? (
                <Link to="/payments" className="money-alert">
                  <Icon name="alert" />
                  <span><strong>{awaiting.length} approved {awaiting.length === 1 ? 'request needs' : 'requests need'} a payment choice</strong><span>Pay now or add it to your next installment.</span></span>
                  <Icon name="chevron-right" />
                </Link>
              ) : (
                <p className="muted">{awaiting ? 'No payments are waiting for you.' : 'Payment status could not be loaded.'}</p>
              )}
            </div>
          )}
        </Loadable>
      </DashPanel>

      <DashPanel index={3} className="span-6" title="Graduation" action={<Link className="btn btn-secondary btn-sm" to="/graduation-plan">View plan</Link>}>
        <Loadable result={graduation} rows={2}>
          {({ hasPlan, planUnknown, exitExams }) => (
            <ul className="status-list">
              <li>
                <span>Graduation plan</span>
                {planUnknown ? <Badge tone="neutral">Unavailable</Badge> : hasPlan ? <Badge tone="success">Accepted</Badge> : <Badge tone="neutral">Not ready yet</Badge>}
              </li>
              <li>
                <span>Exit exam requests</span>
                {exitExams.length === 0 ? <Badge tone="neutral">None</Badge> : <Badge tone={exitExams.some((request) => request.status === 'Pending') ? 'warning' : 'success'}>{exitExams.length} · {exitExams.some((request) => request.status === 'Pending') ? 'Pending' : 'Decided'}</Badge>}
              </li>
            </ul>
          )}
        </Loadable>
      </DashPanel>
    </>
  )
}

function AdminDashboard({ groups }) {
  const result = useLoad(loadAdminOverview)
  return (
    <div className="dash-grid">
      <DashPanel index={0} className="span-12" title="Set up the term">
        <ShortcutList items={pick(groups, 'Academic terms', 'Course catalog', 'Course offerings', 'Manage Elective Mappings')} />
      </DashPanel>
      <DashPanel index={1} className="span-7" title="Accounts" action={<Link className="btn btn-secondary btn-sm" to="/admin/users">Manage accounts</Link>}>
        <Loadable result={result} rows={4}>
          {({ accounts }) => !accounts
            ? <Empty icon="alert" title="Accounts could not be loaded">Open User accounts to try again.</Empty>
            : (
              <table className="data-table dash-table">
                <caption>Accounts by role</caption>
                <thead><tr><th>Role</th><th className="num">Active</th><th className="num">Deactivated</th></tr></thead>
                <tbody>
                  {accounts.map((row) => (
                    <tr key={row.role}>
                      <td>{ROLE_LABELS[row.role]}</td>
                      <td className="num">{row.active}</td>
                      <td className="num">{row.inactive ? <Badge tone="danger">{row.inactive}</Badge> : 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </Loadable>
      </DashPanel>

      <DashPanel index={2} className="span-5" title="Extra-hours payments" action={<Link className="btn btn-secondary btn-sm" to="/admin/extra-hours-financial-records">View records</Link>}>
        <Loadable result={result} rows={3}>
          {({ records }) => {
            if (!records) return <Empty icon="alert" title="Records could not be loaded">Open Financial records to try again.</Empty>
            const byStatus = records.reduce((map, record) => map.set(record.status, (map.get(record.status) || 0) + 1), new Map())
            return records.length === 0
              ? <Empty icon="wallet" title="No payments yet">Payments appear once students settle approved extra hours.</Empty>
              : (
                <ul className="status-list">
                  {[...byStatus].map(([status, count]) => <li key={status}><span>{statusLabel(status)}</span><strong>{count}</strong></li>)}
                </ul>
              )
          }}
        </Loadable>
      </DashPanel>


    </div>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const { groups } = navigationFor(user)

  let body
  if (user.role === 'coordinator') body = <CoordinatorDashboard groups={groups} />
  else if (user.role === 'administrator') body = <AdminDashboard groups={groups} />
  else if (user.role === 'student') body = <StudentDashboard user={user} groups={groups} />
  else body = <StaffDashboard user={user} />

  return (
    <div className="page dashboard">
      <DashboardHeader user={user} />
      {body}
    </div>
  )
}
