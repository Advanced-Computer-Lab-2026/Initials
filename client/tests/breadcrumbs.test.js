import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBreadcrumbs } from '../src/components/breadcrumbs.js'
import { navigationFor } from '../src/navigation.js'

const coordinator = { role: 'coordinator' }
const admin = { role: 'administrator' }

test('an invalid address has a named recovery page and a linked role-specific Home', () => {
  for (const user of [admin, coordinator, { role: 'student', studentType: 'Normal' }]) {
    const trail = buildBreadcrumbs('/missing-page', user)
    assert.equal(trail[0].to, navigationFor(user).home.path)
    assert.equal(trail.at(-1).label, 'Page not found')
  }
})

test('every portal navigation page gets a dashboard and a current-page breadcrumb', () => {
  for (const user of [coordinator, admin, { role: 'ta', inAdvisingSystem: true }, { role: 'dr' }, { role: 'student', studentType: 'Advising' }, { role: 'student', studentType: 'Normal' }]) {
    const { home, groups, account } = navigationFor(user)
    assert.deepEqual(buildBreadcrumbs(home.path, user), [{ label: 'Home', to: home.path }])
    for (const page of [...groups.flatMap(group => group.items), ...account]) {
      const trail = buildBreadcrumbs(page.path, user)
      assert.equal(trail[0].to, home.path)
      assert.equal(trail.at(-1).label, page.name)
      assert.equal(trail.at(-1).to, page.path)
    }
  }
})

test('all new student sections have linked student ancestors and readable section names', () => {
  const names = { profile: 'Profile', advising: 'Advising information', schedule: 'Build schedule', preferences: 'Scheduling preferences', bachelor: 'Bachelor project', 'course-progress': 'Course progress', transcript: 'Transcript', 'schedule-overview': 'Schedule', 'weekly-schedule': 'Weekly schedule', 'workflow-history': 'Scheduling activity', 'schedule-history': 'Processing history' }
  for (const [base, user] of [['', coordinator], ['/admin', admin]]) {
    for (const [section, label] of Object.entries(names)) {
      const trail = buildBreadcrumbs(`${base}/students/student-id/${section}`, user)
      assert.deepEqual(trail.map(item => item.label), ['Home', 'Students', 'Student', label])
      assert.equal(trail[1].to, `${base}/students`)
      assert.equal(trail[2].to, `${base}/students/student-id`)
    }
  }
})

test('advisor student pages keep student and section ancestors when opened directly', () => {
  for (const [section, title] of [['schedule', 'Build schedule'], ['bachelor', 'Bachelor project'], ['course-progress', 'Course progress'], ['transcript', 'Transcript'], ['schedule-overview', 'Schedule']]) {
    const trail = buildBreadcrumbs(`/advisor/students/61-1001/${section}`, { role: 'ta', inAdvisingSystem: true })
    assert.deepEqual(trail.map(item => item.label), ['Home', 'Advising students', 'Student', title])
    assert.equal(trail[2].to, '/advisor/students/61-1001')
  }
})

test('pages outside the sidebar still have their own breadcrumb and valid parents', () => {
  for (const [path, parent, label] of [
    ['/student-search', '/students', 'Find a student'],
    ['/admin/student-search', '/admin/students', 'Find a student'],
    ['/course-progress', '/academic-records', 'Course progress'],
    ['/transcript', '/academic-records', 'Transcript'],
    ['/coordinator/groups/new', '/coordinator/groups', 'New lecture group'],
    ['/coordinator/groups/group-id/edit', '/coordinator/groups', 'Edit lecture group'],
    ['/coordinator/tutorials/tutorial-id/edit', '/coordinator/groups', 'Edit tutorial'],
    ['/student/courses/course-id', '/student/courses', 'Course details'],
    ['/advisor/graduation-plans/new', '/advisor/graduation-plans', 'New graduation plan'],
    ['/advisor/graduation-plans/plan-id', '/advisor/graduation-plans', 'Edit graduation plan'],
  ]) {
    const trail = buildBreadcrumbs(path, coordinator)
    assert.equal(trail.at(-1).label, label)
    assert.equal(trail.at(-2).to, parent)
  }
  assert.deepEqual(buildBreadcrumbs('/coordinator/groups/group-id/tutorials/new', coordinator).map(item => item.label), ['Home', 'Groups and tutorials', 'Lecture group', 'New tutorial'])
})
