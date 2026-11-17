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

export function homePathForUser(user) {
  if (user.role === 'ta' && user.inAdvisingSystem) return '/advisor/students'
  return homePathForRole(user.role)
}
