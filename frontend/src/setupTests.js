import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';

// Session and cart are persisted in localStorage: every test starts clean.
afterEach(() => {
  window.localStorage.clear();
});
