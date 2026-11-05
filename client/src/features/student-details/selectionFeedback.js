export function creditLimitMessage(courses, allowedHours, approvals = [], increaseAllowed = true) {
  if (allowedHours === null || allowedHours === undefined) return 'The credit-hour allowance is unavailable. Complete the student GPA and semester details before saving courses.'
  const covered = new Map()
  if (increaseAllowed) {
    for (const approval of approvals) {
      let remaining = Math.max(0, Number(approval.hours) || 0)
      const ids = new Set((approval.courses || []).map(String))
      for (const course of courses) {
        const id = String(course.id)
        if (!ids.has(id)) continue
        const previous = covered.get(id) || 0
        const hours = Math.min(remaining, Math.max(0, course.creditHours - previous))
        covered.set(id, previous + hours)
        remaining -= hours
      }
    }
  }
  const approved = [...covered.values()].reduce((total, hours) => total + hours, 0)
  const limit = Math.min(34, allowedHours + approved)
  const total = courses.reduce((hours, course) => hours + course.creditHours, 0)
  if (total <= limit) return ''
  return `You selected ${total} credit hours; the current limit is ${limit}. Remove at least ${total - limit} credit hour${total - limit === 1 ? '' : 's'}.${increaseAllowed ? ' Additional hours require approval for these courses before saving.' : ' This student cannot receive extra hours.'}`
}

export function focusError(ref) {
  requestAnimationFrame(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    ref.current?.focus({ preventScroll: true })
  })
}

export function readableError(error) {
  return error.message === 'Failed to fetch' ? 'Could not reach the server. Check your connection and try again.' : error.message
}
