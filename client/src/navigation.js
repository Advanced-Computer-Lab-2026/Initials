// The pages each role can open, grouped the way the sidebar shows them.
// The home page lists the same items with their descriptions.
export function navigationFor(user) {
  const admin = user.role === 'administrator'
  const base = admin ? '/admin' : ''
  const advising = user.role === 'student' && user.studentType === 'Advising'
  const groups = []

  if (admin) {
    groups.push({
      label: 'Academics',
      items: [
        { name: 'Academic terms', path: '/admin/terms', icon: 'calendar', description: 'Set term dates and registration deadlines.' },
        { name: 'Course catalog', path: '/admin/catalog', icon: 'book', description: 'Maintain courses, credit hours and prerequisites.' },
        { name: 'Course offerings', path: '/admin/offerings', icon: 'layers', description: 'Open courses for a term and schedule their sessions.' },
      ],
    })
    groups.push({
      label: 'People',
      items: [
        { name: 'User accounts', path: '/admin/users', icon: 'user', description: 'Activate or deactivate sign-in access.' },
        { name: 'Students', path: '/admin/students', icon: 'users', description: 'Find a student and follow their scheduling progress.' },
      ],
    })
  }

  if (user.role === 'coordinator') {
    groups.push({
      label: 'Scheduling',
      items: [
        { name: 'Groups and tutorials', path: '/coordinator/groups', icon: 'grid', description: 'Build the standard schedule groups for each term.' },
        { name: 'Assign students', path: '/coordinator/assign', icon: 'assign', description: 'Place normal students in a published tutorial.' },
        { name: 'Slot-change requests', path: '/coordinator/slot-change-requests', icon: 'swap', description: 'Search and compare advising-student slot-change requests.' },
      ],
    })
    groups.push({
      label: 'People',
      items: [
        { name: 'Students', path: '/students', icon: 'users', description: 'Find a student and follow their scheduling progress.' },
        { name: 'Advisors', path: '/advisors', icon: 'advisor', description: 'Add or remove advisors by email, and assign students to them.' },
      ],
    })
  }

  if (user.role === 'ta' || user.role === 'dr') {
    groups.push({
      label: 'Teaching',
      items: [
        { name: 'My courses', path: '/teaching', icon: 'book', description: 'The courses you are on and the sessions you teach.' },
      ],
    })
  }

  // A teaching assistant sees the advising pages only while a coordinator has them as an advisor.
  if (user.role === 'ta' && user.inAdvisingSystem) {
    groups.push({
      label: 'Advising',
      items: [
        { name: 'Advising students', path: '/advisor/students', icon: 'users', description: 'Review each advising student’s profile, schedule and records.' },
        { name: 'Slot-change requests', path: '/advisor/slot-change-requests', icon: 'swap', description: 'Review requests from your assigned advising students.' },
      ],
    })
  }

  if (user.role === 'student') {
    groups.push({
      label: 'Schedule',
      items: [
        { name: 'My schedule', path: '/student/schedule', icon: 'calendar', description: 'See your week, then print it or save it as a PDF.' },
        { name: 'Registered courses', path: '/student/courses', icon: 'book', description: 'Your courses this term and where each session meets.' },
        // Whole-schedule swaps are for normal students only (req 34).
        ...(advising ? [] : [{ name: 'Swap groups', path: '/student/swap-groups', icon: 'swap', description: 'Find tutorials you could swap your whole schedule into.' }]),
        // Reqs 35 and 36: whole-schedule swap requests, also normal students only.
        ...(advising ? [] : [{ name: 'Request a swap', path: '/student/swap-request', icon: 'assign', description: 'Ask to swap your whole schedule into one or more tutorials.' }]),
        ...(advising ? [] : [{ name: 'Open swap requests', path: '/student/swap-requests', icon: 'search', description: 'Anonymous requests to swap into your tutorial that you could complete.' }]),
        // Reqs 38 and 39.
        ...(advising ? [] : [{ name: 'My swap requests', path: '/student/my-swap-requests', icon: 'records', description: 'Your submitted and completed swap requests, their statuses, and withdrawing an open one.' }]),
        ...(advising ? [{ name: 'Scheduling preferences', path: '/scheduling-preferences', icon: 'sliders', description: 'Tell your advisor which days and times suit you.' }] : []),
        ...(advising ? [{ name: 'Slot-change requests', path: '/student/slot-change-requests', icon: 'swap', description: 'Review or withdraw a pending request to change a course slot.' }] : []),
      ],
    })
    groups.push({
      label: 'Records',
      items: [
        ...(advising ? [{ name: 'Academic records', path: '/academic-records', icon: 'records', description: 'Course progress and yearly transcripts.' }] : []),
        // Only advising students have a wallet and an advisor (req 15).
        ...(advising ? [{ name: 'Wallet', path: '/wallet', icon: 'wallet', description: 'Your balance and every refund or payment.' }] : []),
        ...(advising ? [{ name: 'My advisor', path: '/my-advisor', icon: 'advisor', description: 'Who advises you and how to reach them.' }] : []),
      ],
    })
  }

  return {
    home: { name: 'Home', path: admin ? '/admin' : '/dashboard', icon: 'home' },
    // A role can end up with nothing in a group (a normal student has no records pages).
    groups: groups.filter((group) => group.items.length > 0),
    account: [
      { name: 'Notifications', path: base + '/notifications', icon: 'bell', description: 'Updates about your schedule and requests.' },
      { name: 'My profile', path: base + '/profile', icon: 'user', description: 'Your account details.' },
    ],
  }
}
