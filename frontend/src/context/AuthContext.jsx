import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  getToken,
  setToken,
  removeToken,
  isTokenExpired,
  getStoredUser,
  setStoredUser,
  decodeToken,
} from '../utils/tokenUtils';
import { getProfileApi } from '../services/auth.service';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // Synchronously initialize user from localStorage if token is valid
  const [user, setUser] = useState(() => {
    const token = getToken();
    if (!token || isTokenExpired(token)) {
      removeToken();
      return null;
    }
    const stored = getStoredUser();
    if (stored) return stored;
    const decoded = decodeToken(token);
    return decoded ? { user_id: decoded.userId ?? decoded.user_id, role: decoded.role } : null;
  });
  const [sessionMessage, setSessionMessage] = useState('');

  // If we already have a valid stored user from localStorage, no need to block the page with a spinner
  const [loading, setLoading] = useState(() => {
    const token = getToken();
    if (!token || isTokenExpired(token)) return false;
    return !getStoredUser();
  });

  const loadUser = useCallback(async () => {
    const token = getToken();
    if (!token || isTokenExpired(token)) {
      removeToken();
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const result = await getProfileApi();
      if (result.success && result.data) {
        setUser(result.data);
        setStoredUser(result.data);
      } else if (result.status === 401 || result.code === 'UNAUTHORIZED' || result.code === 'INVALID_TOKEN') {
        // Genuine authentication failure — token was revoked or expired on backend
        removeToken();
        setUser(null);
      }
      // Note: If result.code === 'NOT_FOUND' or other server hiccup, keep existing session
    } catch (err) {
      console.warn('Could not refresh user profile in background:', err);
      // Do NOT log out on network disconnect / server restart
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const login = useCallback((token, userData) => {
    setToken(token);
    setStoredUser(userData);
    setUser(userData);
    setSessionMessage('');
  }, []);

  const logout = useCallback(() => {
    removeToken();
    setUser(null);
  }, []);

  const clearSessionMessage = useCallback(() => setSessionMessage(''), []);

  useEffect(() => {
    const onUnauthorized = (event) => {
      const msg = event?.detail?.message || 'Your session expired or was revoked. Please sign in again.';
      removeToken();
      setUser(null);
      setSessionMessage(msg);
    };
    const onPasswordChangeRequired = () => {
      setUser((prev) => {
        if (!prev) return prev;
        const next = { ...prev, must_change_password: true };
        setStoredUser(next);
        return next;
      });
    };
    window.addEventListener('wube:unauthorized', onUnauthorized);
    window.addEventListener('wube:password-change-required', onPasswordChangeRequired);
    return () => {
      window.removeEventListener('wube:unauthorized', onUnauthorized);
      window.removeEventListener('wube:password-change-required', onPasswordChangeRequired);
    };
  }, []);

  const value = {
    user,
    loading,
    login,
    logout,
    loadUser,
    sessionMessage,
    clearSessionMessage,
    isAuthenticated: !!user,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
