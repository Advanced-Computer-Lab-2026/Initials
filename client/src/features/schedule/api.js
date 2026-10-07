// Small fetch wrapper for the schedule feature.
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
 * @param {string|null} [options.studentId]  When set, the request is sent as
 *   that student using the temporary dev identity headers. Remove these
 *   headers once the Auth team's login is in place.
 */
export async function api(path, { method = 'GET', body, signal, studentId } = {}) {
  const headers = { Accept: 'application/json' };

  if (body !== undefined) headers['Content-Type'] = 'application/json';

  if (studentId) {
    headers['x-test-role'] = 'Student';
    headers['x-test-student-id'] = studentId;
  }

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Could not reach the server. Check that the backend is running.', null);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.message || `Request failed with status ${response.status}`,
      data,
    );
  }

  return data;
}
