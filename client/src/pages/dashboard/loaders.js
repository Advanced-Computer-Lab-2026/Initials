import api from '../../api/axios'
import { getMyWallet } from '../../api/wallet'
import { api as scheduleApi } from '../../features/schedule/api'
import { scheduleUnavailableReason } from './scheduleAvailability'

const settled = async (requests) => {
  const results = await Promise.allSettled(requests)
  return results.map((result) => (result.status === 'fulfilled' ? result.value.data : null))
}

const when = (item) => new Date(item.createdAt || item.submittedAt || item.updatedAt || 0).getTime()

export async function loadCurrentTerm() {
  const { terms = [] } = await scheduleApi('/schedule-lookups/terms')
  return terms.find((term) => term.isCurrent) ?? null
}

export async function loadCoordinatorQueues() {
  const [extraHours, removals, plans, exitExams] = await settled([
    api.get('/extra-hours', { params: { decision: 'Pending', limit: 5 } }),
    api.get('/mandatory-removals', { params: { status: 'Pending' } }),
    api.get('/graduation-plans/submitted', { params: { status: 'Submitted' } }),
    api.get('/exit-exam-requests', { params: { status: 'Pending' } }),
  ])

  const recent = [
    ...(extraHours?.requests || []).map((item) => ({ key: `eh-${item.id}`, type: 'Extra hours', who: item.student, at: when(item), to: '/coordinator/extra-hours?decision=Pending' })),
    ...(removals?.requests || []).map((item) => ({ key: `mr-${item._id}`, type: 'Course removal', who: item.student, detail: item.course?.courseCode, at: when(item), to: '/coordinator/mandatory-removals' })),
    ...(plans?.plans || []).map((item) => ({ key: `gp-${item._id}`, type: 'Graduation plan', who: item.student, at: when(item), to: '/coordinator/graduation-plans' })),
    ...(exitExams?.requests || []).map((item) => ({ key: `ee-${item._id}`, type: 'Exit exam', who: item.student, detail: item.course?.courseCode, at: when(item), to: '/coordinator/exit-exams' })),
  ].sort((a, b) => b.at - a.at).slice(0, 6)

  return {
    queues: [
      { label: 'Extra-hours requests', icon: 'plus', to: '/coordinator/extra-hours?decision=Pending', count: extraHours?.total ?? extraHours?.requests?.length ?? 0, failed: !extraHours },
      { label: 'Mandatory course removals', icon: 'records', to: '/coordinator/mandatory-removals', count: removals?.requests?.length ?? 0, failed: !removals },
      { label: 'Graduation plans', icon: 'calendar', to: '/coordinator/graduation-plans', count: plans?.plans?.length ?? 0, failed: !plans },
      { label: 'Exit exam requests', icon: 'check', to: '/coordinator/exit-exams', count: exitExams?.requests?.length ?? 0, failed: !exitExams },
    ],
    recent,
  }
}

export async function loadAdvisorOverview() {
  const [students, drafts, extraHours] = await settled([
    api.get('/advisor/students'),
    api.get('/graduation-plans/drafts'),
    api.get('/extra-hours/submitted', { params: { page: 1, limit: 5 } }),
  ])
  const list = students?.students || []
  return {
    students: list,
    studentsFailed: !students,
    drafts: drafts?.plans || [],
    draftsFailed: !drafts,
    extraHours: extraHours?.requests || [],
    extraHoursFailed: !extraHours,
  }
}

export async function loadTeaching() {
  const { data } = await api.get('/teaching/me')
  const courses = data.courses || []
  const sessions = courses.flatMap((course) => (course.sessions || []).map((session) => ({ ...session, courseCode: course.courseCode, courseName: course.courseName })))
  return { courses, sessions }
}

export async function loadStudentWeek(studentId) {
  const term = await loadCurrentTerm()
  if (!term) return { term: null, sessions: [], availability: 'no-term' }
  try {
    const body = await scheduleApi(`/students/${studentId}/schedule?termId=${term.id}`)
    return { term, sessions: body?.schedule?.sessions || [], availability: 'available' }
  } catch (error) {
    const reason = scheduleUnavailableReason(error)
    if (!reason) throw error
    return { term, sessions: [], availability: reason }
  }
}

export async function loadStudentMoney() {
  const [walletBody, requests] = await Promise.allSettled([
    getMyWallet(),
    api.get('/extra-hours/mine', { params: { decision: 'Approved' } }),
  ])
  const approved = requests.status === 'fulfilled' ? requests.value.data.requests || [] : null
  return {
    balance: walletBody.status === 'fulfilled' ? walletBody.value?.wallet?.balance ?? null : null,
    awaiting: approved ? approved.filter((request) => request.settlementStatus === 'AwaitingPaymentChoice') : null,
  }
}

export async function loadStudentAdvisor() {
  const { data } = await api.get('/advisors/me')
  return data.advisor || null
}

export async function loadStudentGraduation(userId) {
  const [plan, exitExams] = await Promise.allSettled([
    api.get(`/graduation-plans/students/${userId}/accepted`),
    api.get(`/students/${userId}/exit-exam-requests`),
  ])
  return {
    hasPlan: plan.status === 'fulfilled' && Boolean(plan.value.data?.plan),
    planUnknown: plan.status === 'rejected' && plan.reason?.response?.status !== 404,
    exitExams: exitExams.status === 'fulfilled' ? exitExams.value.data.requests || [] : [],
  }
}

export async function loadAdminOverview() {
  const [users, records] = await settled([
    api.get('/users'),
    api.get('/extra-hours/financial-records'),
  ])
  const list = Array.isArray(users?.users) ? users.users : null
  const roles = ['student', 'ta', 'dr', 'coordinator', 'administrator']
  return {
    accounts: list && roles.map((role) => ({
      role,
      active: list.filter((user) => user.role === role && user.isActive !== false).length,
      inactive: list.filter((user) => user.role === role && user.isActive === false).length,
    })).filter((row) => row.active + row.inactive > 0),
    records: Array.isArray(records) ? records : null,
  }
}
