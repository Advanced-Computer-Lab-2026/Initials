const API_BASE_URL = import.meta.env?.VITE_API_URL || "";

import { authHeader } from './axios.js';
import { getErrorMessage } from '../utils/feedback.js';

export async function getMyWallet() {
  const response = await fetch(`${API_BASE_URL}/api/wallet/me`, {
    headers: authHeader(),
  }).catch(error => { throw new Error(getErrorMessage(error)); });

  let body = null;
  try {
    body = await response.json();
  } catch {
  }

  if (!response.ok) {
    throw new Error(getErrorMessage({ status: response.status, body }));
  }
  if (!body?.wallet || typeof body.wallet.balance !== 'number' || !Array.isArray(body.wallet.transactions)) {
    throw new Error('The wallet response is incomplete. Refresh to check your latest balance.');
  }
  return body;
}
