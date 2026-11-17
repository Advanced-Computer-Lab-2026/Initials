const API_BASE_URL = import.meta.env?.VITE_API_URL || "";

import { authHeader } from './axios.js';

export async function getMyWallet() {
  const response = await fetch(`${API_BASE_URL}/api/wallet/me`, {
    headers: authHeader(),
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
  }

  if (!response.ok) {
    throw new Error(body?.message || "Check your connection and try again.");
  }
  return body;
}
