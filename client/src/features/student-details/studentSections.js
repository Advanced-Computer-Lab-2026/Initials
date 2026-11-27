export function studentSections(student, user) {
  const advising = student.studentType === 'Advising'
  const coordinator = user?.role === 'coordinator'
  const processing = advising && ['administrator', 'coordinator'].includes(user?.role)
  return [
    { id: 'profile', title: 'Profile', icon: 'user', description: 'Contact details, academic standing and assigned advisor.' },
    ...(advising ? [{ id: 'advising', title: 'Advising information', icon: 'info', description: 'Advising reason, credit allowance and project eligibility.' }] : []),
    ...(advising && coordinator ? [
      { id: 'schedule', title: 'Build schedule', icon: 'calendar', description: 'Courses, times and validation.' },
      { id: 'graduation-plan', title: 'Graduation plan', icon: 'calendar', hidden: true },
      { id: 'preferences', title: 'Scheduling preferences', icon: 'sliders', hidden: true, description: 'Preferred days, times and groups.' },
      { id: 'bachelor', title: 'Bachelor project', icon: 'book', description: '' },
      { id: 'course-progress', title: 'Course progress', icon: 'layers', description: 'Completed courses, remaining requirements and attempts.' },
      { id: 'transcript', title: 'Transcript', icon: 'records', description: '' },
    ] : []),
    ...(!advising && coordinator ? [{ id: 'bachelor', title: 'Bachelor project', icon: 'book', description: 'Project semester and courses.' }] : []),
    { id: 'schedule-overview', title: 'Schedule', icon: 'grid', description: processing ? 'Weekly timetable, scheduling activity and processing history.' : 'Weekly timetable and scheduling activity.' },
    { id: 'weekly-schedule', title: 'Weekly schedule', icon: 'grid', hidden: true, description: 'View the student’s saved timetable and course times.' },
    { id: 'workflow-history', title: 'Scheduling activity', icon: 'swap', hidden: true, description: 'Scheduling actions, status changes and who performed them.' },
    ...(processing ? [{ id: 'schedule-history', title: 'Processing history', icon: 'records', hidden: true, description: 'Processed schedules, reopened versions and their reasons.' }] : []),
  ]
}
