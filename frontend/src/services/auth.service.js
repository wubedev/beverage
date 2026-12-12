import { getToken, API_URL } from '../utils/tokenUtils';
import { handleAuthHttpStatus } from './api.service';

/**
 * Auth API service — the only place with fetch for auth endpoints.
 */

export async function loginApi(email, password) {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return res.json().catch(() => ({
    success: false,
    message: `Login failed with status ${res.status}`,
  }));
}

export async function registerApi(data) {
  const res = await fetch(`${API_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json().catch(() => ({
    success: false,
    message: `Registration failed with status ${res.status}`,
  }));
}

export async function getProfileApi() {
  const token = getToken();
  if (!token) return { success: false, code: 'NO_TOKEN' };

  try {
    const res = await fetch(`${API_URL}/auth/me`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await res.json();
    handleAuthHttpStatus(res.status, data, true);
    return { ...data, status: res.status };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function changePasswordApi(payload) {
  const token = getToken();
  if (!token) return { success: false, message: 'Not authenticated' };
  const res = await fetch(`${API_URL}/auth/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({
    success: false,
    message: `Request failed with status ${res.status}`,
  }));
  if (res.status === 401 && data?.code !== 'INVALID_CREDENTIALS' && data?.code !== 'INVALID_PASSWORD') {
    handleAuthHttpStatus(res.status, data, true);
  }
  return data;
}

export async function getUsersApi() {
  const token = getToken();
  if (!token) return { success: false, message: 'Not authenticated' };
  const res = await fetch(`${API_URL}/auth/users`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({ success: false, message: `Request failed (${res.status})` }));
  handleAuthHttpStatus(res.status, data, true);
  return data;
}

export async function createUserApi(payload) {
  const token = getToken();
  if (!token) return { success: false, message: 'Not authenticated' };
  const res = await fetch(`${API_URL}/auth/users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ success: false, message: `Request failed (${res.status})` }));
  handleAuthHttpStatus(res.status, data, true);
  return data;
}

export async function updateUserApi(id, payload) {
  const token = getToken();
  if (!token) return { success: false, message: 'Not authenticated' };
  const res = await fetch(`${API_URL}/auth/users/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ success: false, message: `Request failed (${res.status})` }));
  handleAuthHttpStatus(res.status, data, true);
  return data;
}

export async function resetUserEmailApi(id, payload) {
  const token = getToken();
  if (!token) return { success: false, message: 'Not authenticated' };
  const res = await fetch(`${API_URL}/auth/users/${id}/reset-email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ success: false, message: `Request failed (${res.status})` }));
  handleAuthHttpStatus(res.status, data, true);
  return data;
}

export async function sendUserVerificationApi(id) {
  const token = getToken();
  if (!token) return { success: false, message: 'Not authenticated' };
  const res = await fetch(`${API_URL}/auth/users/${id}/send-verification`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({ success: false, message: `Request failed (${res.status})` }));
  handleAuthHttpStatus(res.status, data, true);
  return data;
}

export async function verifyEmailApi(token) {
  const res = await fetch(`${API_URL}/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  return res.json().catch(() => ({
    success: false,
    message: 'This verification link is invalid or has expired. Please request a new one.',
  }));
}

export async function resendVerificationApi(email) {
  const res = await fetch(`${API_URL}/auth/resend-verification`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return res.json().catch(() => ({
    success: false,
    message: 'Unable to send the verification email right now. Please try again later.',
  }));
}

export async function initiateUserRecoveryApi(id, payload = {}) {
  const token = getToken();
  if (!token) return { success: false, message: 'Not authenticated' };
  const res = await fetch(`${API_URL}/auth/users/${id}/initiate-recovery`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ success: false, message: `Request failed (${res.status})` }));
  handleAuthHttpStatus(res.status, data, true);
  return data;
}

export async function forgotPasswordApi(email) {
  const res = await fetch(`${API_URL}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return res.json().catch(() => ({
    success: false,
    message: 'Unable to send the reset email right now. Please try again later.',
  }));
}

export async function verifyResetTokenApi(tokenOrPayload) {
  const payload =
    typeof tokenOrPayload === 'string'
      ? { token: tokenOrPayload }
      : { email: tokenOrPayload?.email, code: tokenOrPayload?.code, ...(tokenOrPayload?.token ? { token: tokenOrPayload.token } : {}) };
  const res = await fetch(`${API_URL}/auth/reset-password/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => ({
    success: false,
    message: 'This reset link or code is invalid or has expired. Please request a new one.',
  }));
}

export async function resetPasswordApi(payload) {
  const res = await fetch(`${API_URL}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => ({
    success: false,
    message: 'Could not reset password right now. Please try again.',
  }));
}
