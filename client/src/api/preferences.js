import axios from "axios";
import { authHeader } from './axios.js';
import { attachFeedbackInterceptor } from '../utils/feedback.js';

// One place to change where the backend lives.
const API_BASE_URL = import.meta.env?.VITE_API_URL || "";

const client = axios.create({
  baseURL: `${API_BASE_URL}/api/preferences`,
});
client.interceptors.request.use((config) => ({ ...config, headers: { ...config.headers, ...authHeader() } }));
attachFeedbackInterceptor(client);

// Both functions return the response body. Errors are not caught here, so the
// form can read the server's messages from error.response.data.
export async function getMyPreferences() {
  const response = await client.get("/me");
  return response.data;
}

export async function saveMyPreferences(data) {
  const response = await client.put("/me", data);
  return response.data;
}

// For advisors and coordinators: one student's saved preferences.
export async function getStudentPreferences(studentId) {
  const response = await client.get(`/${encodeURIComponent(studentId)}`);
  return response.data;
}
