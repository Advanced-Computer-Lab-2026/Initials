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
