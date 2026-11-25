import { test } from 'node:test'
import assert from 'node:assert/strict'
import { studentSections } from '../src/features/student-details/studentSections.js'

test('coordinator can reach every existing advising section once', () => {
  const sections = studentSections({ studentType: 'Advising' }, { role: 'coordinator' })
  assert.deepEqual(sections.map(section => section.id), [
    'profile', 'advising', 'schedule', 'graduation-plan', 'preferences', 'bachelor', 'course-progress',
    'transcript', 'schedule-overview', 'weekly-schedule', 'workflow-history', 'schedule-history',
  ])
  assert.equal(new Set(sections.map(section => section.id)).size, sections.length)
  assert.deepEqual(sections.filter(section => !section.hidden && !['profile', 'advising'].includes(section.id)).map(section => section.id), [
    'schedule', 'bachelor', 'course-progress', 'transcript', 'schedule-overview',
  ])
})

test('normal students retain their bachelor tools without advising-only sections', () => {
  const ids = studentSections({ studentType: 'Normal' }, { role: 'coordinator' }).map(section => section.id)
  assert.deepEqual(ids, ['profile', 'bachelor', 'schedule-overview', 'weekly-schedule', 'workflow-history'])
})

test('administrator tiles preserve read-only access without coordinator tools', () => {
  const ids = studentSections({ studentType: 'Advising' }, { role: 'administrator' }).map(section => section.id)
  assert.deepEqual(ids, ['profile', 'advising', 'schedule-overview', 'weekly-schedule', 'workflow-history', 'schedule-history'])
})
