export const FEEDBACK_EVENT = 'guc:feedback'

const STATUS_MESSAGES = {
  400: 'Some information is invalid. Review the highlighted fields and try again.',
  401: 'Your session has expired. Sign in again to continue.',
  403: 'You do not have permission to perform this action.',
  404: 'The requested information could not be found.',
  409: 'This action conflicts with existing data. Refresh the page and review your selection.',
  422: 'The submitted information could not be processed. Review it and try again.',
  429: 'Too many attempts. Wait a moment before trying again.',
  500: 'The server could not complete the request. Please try again.',
  502: 'The service is temporarily unavailable. Please try again shortly.',
  503: 'The service is temporarily unavailable. Please try again shortly.',
  504: 'The request took too long. Check its status before trying again.',
}

function messagesFromBody(body) {
  if (!body || typeof body !== 'object') return []
  const details = Array.isArray(body.errors)
    ? body.errors.map((item) => typeof item === 'string' ? item : item?.message).filter(Boolean)
    : []
  return [body.message, body.error?.message, ...details].filter((item) => typeof item === 'string' && item.trim())
}

export function getErrorMessage(error, fallback = 'The action could not be completed. Please try again.') {
  if (!error) return fallback
  if (typeof error === 'string') return error
  const bodyMessages = messagesFromBody(error.response?.data ?? error.body)
  if (bodyMessages.length > 0) return [...new Set(bodyMessages)].join(' ')
  if (!error.response && (error.code === 'ERR_NETWORK' || error.status === 0 || /^(Failed to fetch|NetworkError)/i.test(error.message || ''))) {
    return 'Could not reach the server. Check that the backend is running and try again.'
  }
  if (['ECONNABORTED', 'ETIMEDOUT'].includes(error.code)) {
    return 'The request took too long. Check its status before trying again.'
  }
  if (error.name === 'SyntaxError' && /json/i.test(error.message || '')) {
    return 'The server returned an incomplete response. Refresh to check the latest information.'
  }
  const status = error.response?.status ?? error.status
  if (STATUS_MESSAGES[status]) return STATUS_MESSAGES[status]
  return error.userMessage || error.message || fallback
}

export function notifyFeedback({ type = 'info', title, message, duration = 5000, auto = false }) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(FEEDBACK_EVENT, {
    detail: { id: `${Date.now()}-${Math.random()}`, type, title, message, duration, auto, at: Date.now() },
  }))
}

function defaultSuccessMessage(config = {}) {
  const url = String(config.url || '')
  if (url.includes('/auth/login')) return 'Signed in successfully.'
  if (url.includes('/forgot-password')) return 'Password reset instructions were requested.'
  if (url.includes('/reset-password')) return 'Your password has been reset successfully.'
  if (url.includes('/preferences')) return 'Scheduling preferences saved successfully.'
  if (url.includes('/status')) return 'Account status updated successfully.'
  const method = String(config.method || '').toUpperCase()
  return method === 'DELETE' ? 'Deleted successfully.' : method === 'POST' ? 'Created successfully.' : 'Changes saved successfully.'
}

export function attachFeedbackInterceptor(client, { onUnauthorized } = {}) {
  client.interceptors.response.use(
    (response) => {
      const method = String(response.config?.method || 'get').toLowerCase()
      if (method !== 'get' && response.config?.feedback !== false) {
        notifyFeedback({
          type: 'success',
          title: 'Done',
          auto: true,
          message: response.data?.message || defaultSuccessMessage(response.config),
        })
      }
      return response
    },
    (error) => {
      const message = getErrorMessage(error)
      error.userMessage = message
      error.message = message
      if (error.response?.status === 401) onUnauthorized?.(error)
      if (error.config?.feedback !== false && String(error.config?.method || 'get').toLowerCase() !== 'get') {
        notifyFeedback({ type: 'error', title: 'That didn’t work', message, duration: 7000 })
      }
      return Promise.reject(error)
    },
  )
}
