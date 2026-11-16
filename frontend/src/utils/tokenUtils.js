const API_URL = import.meta.env.VITE_API_URL || '/api';

/**
 * Get the stored JWT token.
 */
export function getToken() {
  return localStorage.getItem('wube_token');
}

/**
 * Store the JWT token.
 */
export function setToken(token) {
  localStorage.setItem('wube_token', token);
}

/**
 * Remove the stored JWT token.
 */
export function removeToken() {
  localStorage.removeItem('wube_token');
}

/**
 * Check if a token exists.
 */
export function isAuthenticated() {
  return !!getToken();
}

/**
 * Decode JWT payload (without verification — for UI convenience only).
 */
export function decodeToken(token) {
  try {
    const payload = token.split('.')[1];
    return JSON.parse(atob(payload));
  } catch {
    return null;
  }
}

/**
 * Check if token is expired.
 */
export function isTokenExpired(token) {
  const decoded = decodeToken(token);
  if (!decoded || !decoded.exp) return true;
  return Date.now() >= decoded.exp * 1000;
}

export { API_URL };
