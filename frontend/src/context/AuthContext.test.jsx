import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authService } from '../services/authService.js';
import { clearSession, getSession, saveSession, SESSION_STORAGE_KEY } from '../services/session.js';
import { BUYER, PROFE, STAFF } from '../test/authTestUtils.jsx';
import { AuthProvider, canManageCatalog, displayName, useAuth } from './AuthContext.jsx';

vi.mock('../services/authService.js', () => ({
  authService: { login: vi.fn(), logout: vi.fn(), me: vi.fn() },
}));

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
const pending = () => new Promise(() => {});

describe('AuthContext helpers', () => {
  it('only profe or staff manage the catalog', () => {
    expect(canManageCatalog(null)).toBe(false);
    expect(canManageCatalog(BUYER)).toBe(false);
    expect(canManageCatalog(PROFE)).toBe(true);
    expect(canManageCatalog(STAFF)).toBe(true);
  });

  it('greets by first name and falls back to the username', () => {
    expect(displayName(BUYER)).toBe('Ana');
    expect(displayName(STAFF)).toBe('staff_prueba');
    expect(displayName({ username: 'x', first_name: '   ' })).toBe('x');
  });
});

describe('AuthProvider', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => {
    clearSession();
    window.localStorage.clear();
  });

  it('starts logged out without asking /me', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.token).toBeNull();
    expect(authService.me).not.toHaveBeenCalled();
  });

  it('login stores { user, token } in the state and in localStorage', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    act(() => result.current.login({ token: 'token-de-prueba', user: PROFE }));

    expect(result.current.user).toEqual(PROFE);
    expect(result.current.token).toBe('token-de-prueba');
    expect(result.current.canManageCatalog).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY))).toEqual({
      token: 'token-de-prueba',
      user: PROFE,
    });
  });

  it('recovers the stored session and checks /me only once at startup', async () => {
    saveSession({ token: 'token-guardado', user: BUYER });
    const refreshed = { ...BUYER, first_name: 'Ana María' };
    authService.me.mockResolvedValue(refreshed);

    const { result, rerender } = renderHook(() => useAuth(), { wrapper });

    expect(result.current.user).toEqual(BUYER);
    await waitFor(() => expect(result.current.user).toEqual(refreshed));
    rerender();
    rerender();
    expect(authService.me).toHaveBeenCalledTimes(1);
    expect(result.current.token).toBe('token-guardado');
  });

  it('keeps the stored session when the startup check cannot reach the server', async () => {
    saveSession({ token: 'token-guardado', user: BUYER });
    authService.me.mockRejectedValue({ code: 'ERR_NETWORK' });

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(authService.me).toHaveBeenCalled());
    expect(result.current.isAuthenticated).toBe(true);
  });

  it('logout calls the API and clears state and localStorage', async () => {
    saveSession({ token: 'token-de-prueba', user: BUYER });
    authService.me.mockReturnValue(pending());
    authService.logout.mockResolvedValue(undefined);
    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(() => result.current.logout());

    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(result.current.isAuthenticated).toBe(false);
    expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('logout clears the local session even if the API fails', async () => {
    saveSession({ token: 'token-de-prueba', user: BUYER });
    authService.me.mockReturnValue(pending());
    authService.logout.mockRejectedValue({ code: 'ERR_NETWORK' });
    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(() => result.current.logout());

    expect(result.current.isAuthenticated).toBe(false);
    expect(getSession()).toBeNull();
  });

  it('re-renders when the session is closed elsewhere (401 in apiClient)', async () => {
    saveSession({ token: 'token-de-prueba', user: BUYER });
    authService.me.mockReturnValue(pending());
    function Probe() {
      const { isAuthenticated } = useAuth();
      return <p>{isAuthenticated ? 'con sesión' : 'sin sesión'}</p>;
    }
    render(<Probe />, { wrapper });
    expect(screen.getByText('con sesión')).toBeInTheDocument();

    act(() => clearSession());

    expect(screen.getByText('sin sesión')).toBeInTheDocument();
  });

  it('useAuth outside the provider explains the mistake', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useAuth())).toThrow(/AuthProvider/);
  });
});
