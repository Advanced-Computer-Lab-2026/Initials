// Landing page for each account role.
const ROLE_HOME = {
  administrator: '/admin',
  advisor: '/advisor/students',
  coordinator: '/dashboard',
  student: '/dashboard',
}

export function homePathForRole(role) {
  return ROLE_HOME[role] || '/dashboard'
}

// An advisor outside the advising system cannot open the advisor pages, so they land on the dashboard.
export function homePathForUser(user) {
  if (user.role === 'advisor' && !user.inAdvisingSystem) return '/dashboard'
  return homePathForRole(user.role)
}
