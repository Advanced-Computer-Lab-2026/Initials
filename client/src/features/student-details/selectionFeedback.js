export function creditHoursSummary(selected, allowed, bachelor = false) {
  return { selected, allowed: allowed ?? null, extra: bachelor ? selected : allowed == null ? null : Math.max(0, selected - allowed), remaining: allowed == null ? null : Math.max(0, allowed - selected) }
}

export function approvedCreditHours(courses, approvals = []) {
  const covered = new Map()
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
  return [...covered.values()].reduce((total, hours) => total + hours, 0)
}

export function creditLimitMessage(courses, allowedHours, approvals = [], increaseAllowed = true) {
  if (allowedHours === null || allowedHours === undefined) return 'The credit-hour allowance is unavailable. Complete the student GPA and semester details before saving courses.'
  const approved = increaseAllowed ? approvedCreditHours(courses, approvals) : 0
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

export async function readScheduleResponse(response) {
  if ([502, 503, 504].includes(response.status)) {
    throw new Error('Could not reach the scheduling server. Make sure the backend is running, then try again. Refresh the schedule before retrying a save to check whether it succeeded.')
  }
  const text = await response.text()
  let body
  try { body = JSON.parse(text) } catch {
    throw new Error('The server returned an incomplete response. Refresh the schedule to check whether your change was saved, then try again if needed.')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('The scheduling server returned an invalid response. Refresh the page and try again.')
  return body
}
