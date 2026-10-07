import axios from "axios";

// One place to change where the backend lives.
const API_BASE_URL = import.meta.env?.VITE_API_URL || "";

// TEMPORARY: replace with the real login when it exists.
const FAKE_USER_HEADERS = {
  "x-fake-user-id": "64b7f0c2a1d3e4f5a6b7c8d9",
  "x-fake-role": "student",
};

const client = axios.create({
  baseURL: `${API_BASE_URL}/api/preferences`,
  headers: FAKE_USER_HEADERS,
});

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
