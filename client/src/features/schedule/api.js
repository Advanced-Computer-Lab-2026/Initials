import { authHeader } from '../../api/axios'
import { getErrorMessage, notifyFeedback } from '../../utils/feedback'


export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export async function api(path, { method = 'GET', body, signal, feedback = true } = {}) {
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
    if (feedback && requestMethod !== 'GET') notifyFeedback({ type: 'error', title: 'That didn’t work', message: networkError.message, duration: 7000 });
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
    if (feedback && requestMethod !== 'GET') notifyFeedback({ type: 'error', title: 'That didn’t work', message: requestError.message, duration: 7000 });
    throw requestError;
  }

  if (data === null && response.status !== 204) {
    throw new ApiError(502, 'The server returned an incomplete response. Refresh to check the latest information.', null);
  }

  if (feedback && requestMethod !== 'GET') {
    notifyFeedback({
      type: 'success',
      title: 'Done',
      auto: true,
      message: data?.message || (requestMethod === 'DELETE' ? 'Deleted successfully.' : 'Changes saved successfully.'),
    });
  }

  return data;
}
