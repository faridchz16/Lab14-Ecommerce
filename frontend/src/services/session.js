/**
 * Single source of the logged-in session { token, user }. It lives outside
 * React so apiClient can read the token, and is persisted in localStorage
 * so a reload keeps the user logged in. AuthContext subscribes to it.
 */
export const SESSION_STORAGE_KEY = 'tienda.session';

const listeners = new Set();
let current = readStoredSession();

function isValidSession(value) {
  return Boolean(
    value
      && typeof value.token === 'string'
      && value.token
      && value.user
      && typeof value.user === 'object'
      && typeof value.user.username === 'string',
  );
}

function readStoredSession() {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return isValidSession(parsed) ? { token: parsed.token, user: parsed.user } : null;
  } catch {
    // Blocked storage (private mode) or corrupted JSON: start logged out.
    return null;
  }
}

function writeStoredSession(session) {
  try {
    if (session) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Without storage the session still works until the tab is reloaded.
  }
}

function emit() {
  listeners.forEach((listener) => listener());
}

/** Current session or null. Same object until it changes (useSyncExternalStore). */
export function getSession() {
  return current;
}

export function getToken() {
  return current?.token ?? null;
}

export function saveSession({ token, user }) {
  const session = { token, user };
  if (!isValidSession(session)) {
    throw new Error('La sesión necesita un token y un usuario.');
  }
  current = session;
  writeStoredSession(current);
  emit();
}

export function clearSession() {
  if (current === null) {
    return;
  }
  current = null;
  writeStoredSession(null);
  emit();
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-reads localStorage; used when another tab logs in or out. */
export function reloadSessionFromStorage() {
  const stored = readStoredSession();
  if (stored?.token !== current?.token || JSON.stringify(stored?.user) !== JSON.stringify(current?.user)) {
    current = stored;
    emit();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === SESSION_STORAGE_KEY || event.key === null) {
      reloadSessionFromStorage();
    }
  });
}
