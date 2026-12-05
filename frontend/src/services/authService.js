import apiClient from './apiClient.js';

const LOGIN_PATH = '/auth/login/';
const LOGOUT_PATH = '/auth/logout/';
const ME_PATH = '/auth/me/';

/**
 * Authentication endpoints of the accounts app.
 * user = { id, username, first_name, last_name, email, is_staff, is_profe }.
 */
export const authService = {
  /** POST /api/auth/login/ with { username, password } -> { token, user }. */
  async login({ username, password }) {
    const response = await apiClient.post(LOGIN_PATH, { username, password });
    return response.data;
  },

  /** POST /api/auth/logout/: deletes the token on the server (204). */
  async logout() {
    await apiClient.post(LOGOUT_PATH);
  },

  /** GET /api/auth/me/ -> user of the token sent in Authorization. */
  async me({ signal } = {}) {
    const response = await apiClient.get(ME_PATH, { signal });
    return response.data;
  },
};

export default authService;
