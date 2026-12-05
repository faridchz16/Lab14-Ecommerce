/* eslint-disable react-refresh/only-export-components --
   AuthProvider, useAuth and the context live together on purpose (one
   import for the app); the only cost is a full reload when editing this file. */
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { authService } from '../services/authService.js';
import { clearSession, getSession, getToken, saveSession, subscribe } from '../services/session.js';

export const AuthContext = createContext(null);

/** Profe group or staff: the only users who manage the catalog. */
export function canManageCatalog(user) {
  return Boolean(user && (user.is_staff || user.is_profe));
}

/** Name for the header greeting: first name, or the username if empty. */
export function displayName(user) {
  return user?.first_name?.trim() || user?.username || '';
}

/**
 * Keeps { user, token } in sync with services/session.js (React state +
 * localStorage). It asks /api/auth/me/ only once, when the app starts with a
 * stored token, to refresh the user; a 401 there closes the session through
 * the apiClient interceptor.
 */
export function AuthProvider({ children }) {
  const session = useSyncExternalStore(subscribe, getSession, getSession);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      return undefined;
    }
    const controller = new AbortController();
    authService
      .me({ signal: controller.signal })
      .then((user) => {
        // Ignore the answer if the user logged out or in again meanwhile.
        if (getToken() === token) {
          saveSession({ token, user });
        }
      })
      .catch(() => {
        // 401 is handled by apiClient; a network error keeps the stored
        // session so the store still works when Django restarts.
      });
    return () => controller.abort();
  }, []);

  const login = useCallback(({ token, user }) => saveSession({ token, user }), []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Even if the server is down, the local session is closed.
    } finally {
      clearSession();
    }
  }, []);

  const value = useMemo(() => {
    const user = session?.user ?? null;
    return {
      user,
      token: session?.token ?? null,
      isAuthenticated: Boolean(session),
      canManageCatalog: canManageCatalog(user),
      login,
      logout,
    };
  }, [session, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe usarse dentro de <AuthProvider>.');
  }
  return context;
}
