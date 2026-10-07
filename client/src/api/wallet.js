// One place to change where the backend lives.
const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

// TEMPORARY: these headers will be replaced by real login.
const FAKE_USER_HEADERS = {
  "x-fake-user-id": "64b7f0c2a1d3e4f5a6b7c8d9",
  "x-fake-role": "student",
};

// Returns the response body: { wallet: { balance, transactions } }.
// Throws an Error carrying the server's message when the response is not ok.
export async function getMyWallet() {
  const response = await fetch(`${API_BASE_URL}/api/wallet/me`, {
    headers: FAKE_USER_HEADERS,
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    // The body was not JSON; fall through to the generic message below.
  }

  if (!response.ok) {
    throw new Error(body?.message || `Request failed (${response.status})`);
  }
  return body;
}
