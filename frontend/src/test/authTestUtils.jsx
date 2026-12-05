/* eslint-disable react-refresh/only-export-components -- test helpers, never hot-reloaded. */
import { vi } from 'vitest';
import { AuthContext, canManageCatalog } from '../context/AuthContext.jsx';

// Invented users for the tests only; nothing here exists in a real database.
export const BUYER = {
  id: 10,
  username: 'comprador_prueba',
  first_name: 'Ana',
  last_name: 'Prueba',
  email: '',
  is_staff: false,
  is_profe: false,
};
export const PROFE = { ...BUYER, id: 11, username: 'profe_prueba', first_name: 'Luis', is_profe: true };
export const STAFF = { ...BUYER, id: 12, username: 'staff_prueba', first_name: '', is_staff: true };

/** Context value with a fixed user (or none), without network or storage. */
export function fakeAuth(user = null, overrides = {}) {
  return {
    user,
    token: user ? 'token-de-prueba' : null,
    isAuthenticated: Boolean(user),
    canManageCatalog: canManageCatalog(user),
    login: vi.fn(),
    logout: vi.fn(),
    ...overrides,
  };
}

export function FakeAuthProvider({ user = null, value, children }) {
  return <AuthContext.Provider value={value ?? fakeAuth(user)}>{children}</AuthContext.Provider>;
}
