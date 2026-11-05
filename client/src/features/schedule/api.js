import { authHeader } from '../../api/axios'
import { getErrorMessage, notifyFeedback } from '../../utils/feedback'

// Small fetch wrapper for the schedule feature. Requests carry the signed-in user's token.
// All paths are relative to /api (Vite proxies them to the Express server).

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

/**
 * @param {string} path      e.g. "/students/123/schedule?termId=456"
 * @param {object} options
 * @param {string} [options.method]
 * @param {object} [options.body]
 * @param {AbortSignal} [options.signal]
 */
export async function api(path, { method = 'GET', body, signal } = {}) {
  const requestMethod = method.toUpperCase();
  const headers = { Accept: 'application/json', ...authHeader() };

  if (body !== undefined) headers['Content-Type'] = 'application/json';


  let response;
  try {
    response = await fetch(`/api${path}`, {
      method: requestMethod,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    const networkError = new ApiError(0, 'Could not reach the server. Check that the backend is running.', null);
    if (requestMethod !== 'GET') notifyFeedback({ type: 'error', title: 'That didn’t work', message: networkError.message, duration: 7000 });
    throw networkError;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const requestError = new ApiError(
      response.status,
      data?.message || `Request failed with status ${response.status}`,
      data,
    );
    requestError.message = getErrorMessage(requestError);
    if (requestMethod !== 'GET') notifyFeedback({ type: 'error', title: 'That didn’t work', message: requestError.message, duration: 7000 });
    throw requestError;
  }

  if (requestMethod !== 'GET') {
    notifyFeedback({
      type: 'success',
      title: 'Done',
      auto: true,
      message: data?.message || (requestMethod === 'DELETE' ? 'Deleted successfully.' : 'Changes saved successfully.'),
    });
  }

  return data;
}
