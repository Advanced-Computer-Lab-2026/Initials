// Only known schedule-availability responses are empty states. Keep missing users,
// missing routes, permission failures and server/network problems as real errors.
export function scheduleUnavailableReason(error) {
  if (error?.status !== 404) return null
  const message = String(error.body?.message || error.message || '').trim().replace(/\.$/, '')
  if (message === 'Your schedule is not ready for review yet') return 'not-ready'
  if (['No schedule is available for this student and term', 'No processed schedule is available for this student and term'].includes(message)) return 'not-assigned'
  return null
}
