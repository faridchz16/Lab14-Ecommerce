export const DEFAULT_AFTER_LOGIN = '/catalogo';

/**
 * Path to return to after logging in, taken from ?next=. Only paths inside
 * this app are accepted ("/..."), never "//host" or "https://...", so a
 * crafted link cannot send the user to another site (open redirect).
 */
export function safeNextPath(next, fallback = DEFAULT_AFTER_LOGIN) {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return fallback;
  }
  // The login page itself would be a dead end.
  if (next === '/ingresar' || next.startsWith('/ingresar?')) {
    return fallback;
  }
  return next;
}
