function readableValidation(message) {
  if (/both preferredDays and avoidedDays/i.test(message)) {
    return message.replace(/A day cannot be in both preferredDays and avoidedDays:/i, 'Choose either Preferred or Avoid for:')
  }
  if (/"from" must be earlier than "to"/i.test(message)) return 'End time must be later than start time.'
  if (/note.*(longer|maximum|maxlength)/i.test(message)) return 'Keep your note within 500 characters.'
  return message
}

export function preferenceError(error, operation = 'save') {
  const loading = operation === 'load'
  const status = error?.response?.status
  const body = error?.response?.data
  const message = typeof body?.message === 'string' ? body.message.trim() : ''
  const result = { title: loading ? 'Preferences could not be loaded' : 'Preferences could not be saved',
    headline: '', details: [], fieldErrors: [], retryable: true }

  if (!status) {
    result.title = 'Connection interrupted'
    result.headline = loading
      ? 'We could not load your preferences. Check your connection and try again.'
      : 'We could not confirm whether your changes were saved. Your choices are still here; check your connection and try saving again.'
  } else if (status === 401) {
    result.title = 'Please sign in again'
    result.headline = 'Your session has expired. Sign in again to continue.'
    result.retryable = false
  } else if (status === 403 && /deadline/i.test(message)) {
    result.title = 'The advising deadline has passed'
    result.headline = 'Scheduling preferences are closed for changes. Contact your advisor if you need help.'
    result.retryable = false
  } else if (status === 403) {
    result.title = 'Preferences are unavailable for this account'
    result.headline = message || 'This account does not have permission to access scheduling preferences.'
    result.retryable = false
  } else if (status === 404) {
    result.headline = 'The scheduling preferences service is unavailable. Try again later or contact support if this continues.'
  } else if (status === 400 || status === 422) {
    result.title = 'Check your preferences'
    const errors = Array.isArray(body?.errors) ? body.errors : []
    for (const item of errors) {
      const text = typeof item === 'string' ? item : item?.message
      if (typeof text !== 'string' || !text.trim()) continue
      const field = typeof item === 'object' ? String(item.path || item.field || '') : ''
      const source = `${field} ${text}`
      const section = /preferredDays|avoidedDays|daysOff/i.test(source) ? 'days'
        : /preferredTimeRanges|avoidedTimeRanges|"from"|"to"|HH:MM/i.test(source) ? 'times'
          : /preferredGroups/i.test(source) ? 'groups' : /note/i.test(source) ? 'note'
            : /priorityOrder/i.test(source) ? 'priorities' : null
      const detail = readableValidation(text)
      if (section) {
        if (!result.fieldErrors.some(error => error.section === section && error.message === detail)) result.fieldErrors.push({ section, message: detail })
      } else if (!result.details.includes(detail)) result.details.push(detail)
    }
    result.headline = result.fieldErrors.length ? 'Review the highlighted sections, then save again.'
      : message && message !== 'Invalid preferences' ? message : 'Review your choices, then save again.'
  } else if (status === 429) {
    result.title = 'Please wait before trying again'
    result.headline = 'Too many requests were made. Wait a moment, then try again.'
  } else {
    result.headline = loading ? 'The server could not load your preferences. Please try again shortly.'
      : 'The server could not confirm your save. Your choices are still here; please try again shortly.'
  }
  return result
}
