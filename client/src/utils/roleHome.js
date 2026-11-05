// Landing page for each account role.
const ROLE_HOME = {
  administrator: '/admin',
  ta: '/dashboard',
  dr: '/dashboard',
  coordinator: '/dashboard',
  student: '/dashboard',
}

export function homePathForRole(role) {
  return ROLE_HOME[role] || '/dashboard'
}

// A teaching assistant who is an advisor starts on their advising students; everyone else on their home page.
export function homePathForUser(user) {
  if (user.role === 'ta' && user.inAdvisingSystem) return '/advisor/students'
  return homePathForRole(user.role)
}
