import axios from 'axios';
import { attachFeedbackInterceptor } from '../utils/feedback.js';

export const TOKEN_KEY = 'token';

export const API_BASE_URL = import.meta.env?.VITE_API_URL || '/api';

// For the fetch-based feature pages, which do not go through the axios instance.
export function authHeader() {
  const token = typeof localStorage === 'undefined' ? null : localStorage.getItem(TOKEN_KEY);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// The admin pages call the global axios with absolute /api paths, so they need the token too.
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const api = axios.create({
  baseURL: API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const clearInvalidSession = () => localStorage.removeItem(TOKEN_KEY);
attachFeedbackInterceptor(axios, { onUnauthorized: clearInvalidSession });
attachFeedbackInterceptor(api, { onUnauthorized: clearInvalidSession });

export default api;
