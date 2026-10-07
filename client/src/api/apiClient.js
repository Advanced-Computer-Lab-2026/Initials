// Central API client. All requests go through this helper so that
// base URL, headers, and error handling stay consistent.

const BASE_URL = "http://127.0.0.1:5000";

// ⚠️ DEV ONLY: headers to impersonate roles until Auth team ships.
// Remove once real auth is in place.
function devHeaders() {
  return {
    "x-test-role": localStorage.getItem("dev-role") || "Coordinator",
  };
}

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;

  const response = await fetch(url, {
    ...options,
    cache: "no-store",  
    headers: {
      "Content-Type": "application/json",
      ...devHeaders(),
      ...(options.headers || {}),
    },
  });

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const error = new Error(
      data?.message || `Request failed with status ${response.status}`
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const api = {
  get: (path) => request(path, { method: "GET" }),
  post: (path, body) =>
    request(path, { method: "POST", body: JSON.stringify(body) }),
  put: (path, body) =>
    request(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: (path, body) =>
    request(path, {
      method: "PATCH",
      body: body ? JSON.stringify(body) : undefined,
    }),
  del: (path) => request(path, { method: "DELETE" }),
};