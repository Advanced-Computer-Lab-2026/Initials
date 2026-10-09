// One place to change where the backend lives.
const API_BASE_URL = import.meta.env?.VITE_API_URL || "";

import { authHeader } from './axios.js';

// Returns the response body: { wallet: { balance, transactions } }.
// Throws an Error carrying the server's message when the response is not ok.
export async function getMyWallet() {
  const response = await fetch(`${API_BASE_URL}/api/wallet/me`, {
    headers: authHeader(),
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    // The body was not JSON; fall through to the generic message below.
  }

  if (!response.ok) {
    throw new Error(body?.message || "Check your connection and try again.");
  }
  return body;
}
