import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearSession,
  getSession,
  getToken,
  reloadSessionFromStorage,
  saveSession,
  SESSION_STORAGE_KEY,
  subscribe,
} from './session.js';

const session = { token: 'token-de-prueba', user: { id: 1, username: 'comprador_prueba' } };

describe('session store', () => {
  afterEach(() => {
    clearSession();
    window.localStorage.clear();
  });

  it('saves the session in memory and in localStorage', () => {
    saveSession(session);

    expect(getSession()).toEqual(session);
    expect(getToken()).toBe('token-de-prueba');
    expect(JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY))).toEqual(session);
  });

  it('clears memory and localStorage', () => {
    saveSession(session);
    clearSession();

    expect(getSession()).toBeNull();
    expect(getToken()).toBeNull();
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('notifies subscribers and stops after unsubscribing', () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    saveSession(session);
    clearSession();
    unsubscribe();
    saveSession(session);

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('rejects a session without token or user', () => {
    expect(() => saveSession({ token: '', user: session.user })).toThrow();
    expect(() => saveSession({ token: 'x', user: null })).toThrow();
    expect(getSession()).toBeNull();
  });

  it('picks up a login made in another tab', () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    reloadSessionFromStorage();
    expect(getSession()).toEqual(session);
  });

  it('ignores corrupted data in localStorage', () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, '{no es json');
    reloadSessionFromStorage();
    expect(getSession()).toBeNull();
  });
});

describe('session store on page load', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.resetModules();
  });

  it('restores a stored session when the module loads (page reload)', async () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    vi.resetModules();
    const fresh = await import('./session.js');
    expect(fresh.getSession()).toEqual(session);
  });

  it('starts logged out when storage is blocked', async () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.resetModules();
    const fresh = await import('./session.js');
    expect(fresh.getSession()).toBeNull();
    spy.mockRestore();
  });
});
