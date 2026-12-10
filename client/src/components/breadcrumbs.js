import { matchPath } from 'react-router-dom'
import { navigationFor } from '../navigation.js'
import { studentSections } from '../features/student-details/studentSections.js'

const sectionNames = Object.fromEntries(studentSections({ studentType: 'Advising' }, { role: 'coordinator' }).map(section => [section.id, section.title]))
const extraPages = [
  ['/extra-hours-financial-records/:chargeId', '/extra-hours-financial-records', 'Financial records', 'Transaction details'],
  ['/admin/extra-hours-financial-records/:chargeId', '/admin/extra-hours-financial-records', 'Financial records', 'Transaction details'],
  ['/student-search', '/students', 'Students', 'Find a student'],
  ['/admin/student-search', '/admin/students', 'Students', 'Find a student'],
  ['/academic-records', null, null, 'Academic records'],
  ['/course-progress', '/academic-records', 'Academic records', 'Course progress'],
  ['/transcript', '/academic-records', 'Academic records', 'Transcript'],
  ['/scheduling-preferences', null, null, 'Scheduling preferences'],
  ['/student/courses/:offeringId', '/student/courses', 'Registered courses', 'Course details'],
  ['/coordinator/groups/new', '/coordinator/groups', 'Groups and tutorials', 'New lecture group'],
  ['/coordinator/groups/:groupId/edit', '/coordinator/groups', 'Groups and tutorials', 'Edit lecture group'],
  ['/coordinator/groups/:groupId/tutorials/new', '/coordinator/groups', 'Groups and tutorials', 'New tutorial'],
  ['/coordinator/tutorials/:templateId/edit', '/coordinator/groups', 'Groups and tutorials', 'Edit tutorial'],
  ['/advisor/graduation-plans/new', '/advisor/graduation-plans', 'Graduation plans', 'New graduation plan'],
  ['/advisor/graduation-plans/:planId', '/advisor/graduation-plans', 'Graduation plans', 'Edit graduation plan'],
  ['/evaluations/new', '/evaluations', 'Evaluations', 'New evaluation'],
  ['/evaluations/project/:projectId', '/evaluations', 'Evaluations', 'Project evaluation'],
  ['/evaluations/:id', '/evaluations', 'Evaluations', 'Evaluation'],
]

export function buildBreadcrumbs(pathname, user) {
  const { home, groups, account } = navigationFor(user)
  const trail = [{ label: 'Home', to: home.path }]
  if (pathname === home.path) return trail

  const advisingStudent = matchPath('/advisor/students/:studentId/:section?', pathname)
  if (advisingStudent) {
    trail.push({ label: 'Advising students', to: '/advisor/students' },
      { label: 'Student', to: `/advisor/students/${advisingStudent.params.studentId}` })
    if (advisingStudent.params.section) trail.push({ label: sectionNames[advisingStudent.params.section] || 'Student section', to: pathname })
    return trail
  }

  const student = matchPath('/students/:id/:section?', pathname) || matchPath('/admin/students/:id/:section?', pathname)
  if (student) {
    const base = pathname.startsWith('/admin/') ? '/admin' : ''
    trail.push({ label: 'Students', to: `${base}/students` }, { label: 'Student', to: `${base}/students/${student.params.id}` })
    if (student.params.section) trail.push({ label: sectionNames[student.params.section] || 'Student section', to: pathname })
    return trail
  }

  const extra = extraPages.find(([pattern]) => matchPath(pattern, pathname))
  if (extra) {
    const [, parentPath, parentLabel, label] = extra
    if (parentPath) trail.push({ label: parentLabel, to: parentPath })
    const tutorial = matchPath('/coordinator/groups/:groupId/tutorials/new', pathname)
    if (tutorial) trail.push({ label: 'Lecture group', to: `/coordinator/groups/${tutorial.params.groupId}/edit` })
    trail.push({ label, to: pathname })
    return trail
  }

  const page = [...groups.flatMap(group => group.items), ...account].find(item => item.path === pathname)
  if (page) trail.push({ label: page.name, to: page.path })
  else trail.push({ label: 'Page not found', to: pathname })
  return trail
}
