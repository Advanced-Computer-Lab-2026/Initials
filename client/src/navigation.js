export function navigationFor(user) {
  const admin = user.role === 'administrator'
  const base = admin ? '/admin' : ''
  const advising = user.role === 'student' && user.studentType === 'Advising'
  const groups = []

  if (admin) {
    groups.push({
      label: 'Terms and courses',
      hint: 'Prepare the term before students register.',
      items: [
        { name: 'Academic terms', path: '/admin/terms', icon: 'calendar', description: 'Set term dates and registration deadlines.' },
        { name: 'Course catalog', path: '/admin/catalog', icon: 'book', description: 'Maintain courses, credit hours and prerequisites.' },
        { name: 'Manage Elective Mappings', path: '/admin/elective-mappings', icon: 'layers', description: 'Link catalogue electives to career paths and skills.' },
        { name: 'Course offerings', path: '/admin/offerings', icon: 'layers', description: 'Open courses for a term and schedule their sessions.' },
      ],
    })
    groups.push({
      label: 'Users',
      hint: 'Who can sign in, and every student’s progress.',
      items: [
        { name: 'User accounts', path: '/admin/users', icon: 'user', description: 'Activate or deactivate sign-in access.' },
        { name: 'Students', path: '/admin/students', icon: 'users', description: 'Find a student and follow their scheduling progress.' },
      ],
    })
    groups.push({
      label: 'Payments',
      hint: 'Money owed and paid for extra hours.',
      items: [
        { name: 'Financial records', path: '/admin/extra-hours-financial-records', icon: 'wallet', description: 'Review extra-hours payments and deferred charges.' },
      ],
    })
    groups.push({
      label: 'Oversight',
      items: [
        { name: 'Schedule history', path: '/admin/schedule-history', icon: 'records', description: 'See who processed or reopened each advising schedule, and when.' },
      ],
    })
  }

  if (user.role === 'coordinator') {
    groups.push({
      label: 'Class schedules',
      hint: 'Build the term’s schedule groups and place students in them.',
      items: [
        { name: 'Groups and tutorials', path: '/coordinator/groups', icon: 'grid', description: 'Build the standard schedule groups for each term.' },
        { name: 'Slot-change requests', path: '/coordinator/slot-change-requests', icon: 'swap', description: 'Search and compare advising-student slot-change requests.' },
      ],
    })
    groups.push({
      label: 'Oversight',
      items: [
        { name: 'Pending work', path: '/pending-work', icon: 'layers', description: 'See what is holding each student up and which requests need a decision.' },
        { name: 'Schedule history', path: '/schedule-history', icon: 'records', description: 'See who processed or reopened each advising schedule, and when.' },
      ],
    })
    groups.push({
      label: 'Students and advisors',
      hint: 'Look up a student or manage the advising team.',
      items: [
        { name: 'Students', path: '/students', icon: 'users', description: 'Find a student and follow their scheduling progress.' },
        { name: 'Advisors', path: '/advisors', icon: 'advisor', description: 'Add or remove advisors by email, and assign students to them.' },
      ],
    })
    groups.push({
      label: 'Academic approvals',
      hint: 'Requests from advisors that need your decision.',
      items: [
        { name: 'Mandatory course removals', path: '/coordinator/mandatory-removals', icon: 'records', description: 'Approve or reject requests to remove a mandatory course.' },
        { name: 'Graduation plans', path: '/coordinator/graduation-plans', icon: 'calendar', description: 'Accept submitted graduation plans or return them to the advisor.' },
        { name: 'Exit exam requests', path: '/coordinator/exit-exams', icon: 'check', description: 'Approve or reject exit exam requests.' },
      ],
    })
    groups.push({
      label: 'Extra hours and payments',
      hint: 'Decide extra-hours requests and follow what students pay.',
      items: [
        { name: 'Extra-hours requests', path: '/coordinator/extra-hours', icon: 'plus', description: 'Review and decide advisor requests for extra hours.' },
        { name: 'Financial records', path: '/extra-hours-financial-records', icon: 'wallet', description: 'Review extra-hours payments, refunds and deferred charges.' },
      ],
    })
  }

  if (user.role === 'ta' || user.role === 'dr') {
    groups.push({
      label: 'Teaching',
      hint: 'The courses and sessions you teach.',
      items: [
        { name: 'My courses', path: '/teaching', icon: 'book', description: 'The courses you are on and the sessions you teach.' },
        { name: 'JTA recruitment', path: '/teaching/jta', icon: 'users', description: user.role === 'dr' ? 'Publish JTA vacancies for your labs.' : 'Review JTA applications for your courses.' },
        { name: 'Evaluations', path: '/evaluations', icon: 'clock', description: 'Open evaluation slots for a course and see which teams booked.' },
      ],
    })
  }

  if (user.role === 'ta' && user.inAdvisingSystem) {
    groups.push({
      label: 'My advising students',
      hint: 'Everything you do for the students you advise.',
      items: [
        { name: 'Advising students', path: '/advisor/students', icon: 'users', description: 'Review each advising student’s profile, schedule and records.' },
        { name: 'Graduation plans', path: '/advisor/graduation-plans', icon: 'calendar', description: 'Plan a student’s remaining courses and submit the plan to the coordinator.' },
        { name: 'Removals and exit exams', path: '/advisor/requests', icon: 'records', description: 'Request a mandatory course removal or an exit exam for a student.' },
        { name: 'Extra-hours requests', path: '/advisor/extra-hours', icon: 'plus', description: 'Request and track extra hours for your advising students.' },
        { name: 'Slot-change requests', path: '/advisor/slot-change-requests', icon: 'swap', description: 'Review requests from your assigned advising students.' },
      ],
    })
  }

  if (user.role === 'student') {
    groups.push({
      label: 'My classes',
      hint: 'Your week, your courses and where they meet.',
      items: [
        { name: 'My schedule', path: '/student/schedule', icon: 'calendar', description: 'See your week, then print it or save it as a PDF.' },
        { name: 'Registered courses', path: '/student/courses', icon: 'book', description: 'Your courses this term and where each session meets.' },
        { name: 'Course projects', path: '/student/projects', icon: 'users', description: 'Find project partners, manage applications, and view your team.' },
        { name: 'JTA recruitment', path: '/student/jta', icon: 'users', description: 'Browse lab vacancies and track your JTA applications.' },
        ...(advising ? [{ name: 'Scheduling preferences', path: '/scheduling-preferences', icon: 'sliders', description: 'Tell your advisor which days and times suit you.' }] : []),
        ...(advising ? [{ name: 'Slot-change requests', path: '/student/slot-change-requests', icon: 'swap', description: 'Review or withdraw a pending request to change a course slot.' }] : []),
        { name: 'Career Path', path: '/career-path', icon: 'layers', description: 'Find electives that match your career goals and skills.' },
        { name: 'Evaluations', path: '/evaluations', icon: 'clock', description: 'Register your project team and book an evaluation slot.' },
      ],
    })
    if (!advising) {
      groups.push({
        label: 'Schedule swaps',
        items: [
          { name: 'Schedule swaps', path: '/student/swap-request', icon: 'swap', description: 'Compare full schedules, request a swap and track your requests.' },
        ],
      })
    }
    if (advising) {
      groups.push({
        label: 'My studies',
        hint: 'Your grades, your path to graduation and your advisor.',
        items: [
          { name: 'Academic records', path: '/academic-records', icon: 'records', description: 'Course progress and yearly transcripts.' },
          { name: 'Graduation plan', path: '/graduation-plan', icon: 'check', description: 'Your accepted graduation plan and exit exam requests.' },
        ],
      })
      groups.push({
        label: 'Extra hours and payments',
        hint: 'Approved extra hours, what you owe and your balance.',
        items: [
          { name: 'My extra-hours requests', path: '/student/extra-hours', icon: 'plus', description: 'Review approved extra-hours requests and their status.' },
          { name: 'Extra-hours payments', path: '/payments', icon: 'wallet', description: 'Pay approved extra hours or defer to your next installment.' },
          { name: 'Wallet', path: '/wallet', icon: 'layers', description: 'Your balance and every refund or payment.' },
        ],
      })
    }
  }

  // Keep the existing destinations and screens; only reorganize their navigation groups.
  const pages = new Map(groups.flatMap(group => group.items).map(item => [item.path, item]))
  function regroup(definitions) {
    const next = definitions.map(([label, paths]) => ({ label, items: paths.map(path => pages.get(path)).filter(Boolean) }))
    groups.splice(0, groups.length, ...next)
  }

  if (admin) regroup([
    ['Academic setup', ['/admin/terms', '/admin/catalog', '/admin/offerings', '/admin/elective-mappings']],
    ['People', ['/admin/users', '/admin/students']],
    ['Records & payments', ['/admin/schedule-history', '/admin/extra-hours-financial-records']],
  ])
  if (user.role === 'coordinator') regroup([
    ['Students & advising', ['/students', '/advisors', '/coordinator/graduation-plans']],
    ['Scheduling & records', ['/coordinator/groups', '/pending-work', '/schedule-history', '/extra-hours-financial-records']],
    ['Requests & approvals', ['/coordinator/slot-change-requests', '/coordinator/mandatory-removals', '/coordinator/extra-hours', '/coordinator/exit-exams']],
  ])
  if (user.role === 'ta' && user.inAdvisingSystem) regroup([
    ['Students & teaching', ['/advisor/students', '/teaching', '/teaching/jta', '/evaluations', '/advisor/graduation-plans']],
    ['Requests', ['/advisor/requests', '/advisor/extra-hours', '/advisor/slot-change-requests']],
  ])
  if (user.role === 'student') regroup(advising ? [
    ['Classes & scheduling', ['/student/schedule', '/student/courses', '/evaluations', '/scheduling-preferences', '/student/slot-change-requests']],
    ['Studies & advising', ['/student/projects', '/student/jta', '/academic-records', '/graduation-plan', '/career-path']],
    ['Extra hours & payments', ['/student/extra-hours', '/payments', '/wallet']],
  ] : [
    ['My classes', ['/student/schedule', '/student/courses', '/evaluations', '/student/swap-request', '/career-path']],
    ['Coursework', ['/student/projects', '/student/jta']],
  ])

  // Feature 02: every role can look up free rooms. Added after the regrouping above so it is never dropped.
  groups.push({
    label: 'Campus',
    items: [
      { name: 'Room availability', path: base + '/rooms', icon: 'search', description: 'Find rooms with no class at a given day and slot.' },
    ],
  })

  return {
    home: { name: 'Home', path: admin ? '/admin' : '/dashboard', icon: 'home' },
    groups: groups.filter((group) => group.items.length > 0),
    account: [
      { name: 'Notifications', path: base + '/notifications', icon: 'bell', description: 'Updates about your schedule and requests.' },
      { name: 'My profile', path: base + '/profile', icon: 'user', description: 'Your account details.' },
    ],
  }
}
