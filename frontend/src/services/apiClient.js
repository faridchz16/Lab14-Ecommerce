import axios from 'axios';
import { API_BASE_URL, API_TIMEOUT_MS } from './config.js';
import { clearSession, getToken } from './session.js';

/**
 * Shared Axios instance. Every request of the app goes through it, so the
 * base URL, timeout and authentication header are configured only once.
 */
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  // No fixed Content-Type: Axios sends objects as JSON and lets the browser
  // set multipart/form-data (with its boundary) for FormData. A fixed JSON
  // type would make Axios serialize FormData to JSON and drop the image.
  headers: { Accept: 'application/json' },
});

// DRF TokenAuthentication expects: "Authorization: Token <key>".
// The key comes from the logged-in session, read on every request.
apiClient.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Token ${token}`;
  }
  return config;
});

// 401 to a request sent with the current token: the token was deleted or
// expired on the server, so the session is closed. A 403 keeps it: the
// user is logged in but lacks permission for that operation.
apiClient.interceptors.response.use(undefined, (error) => {
  const sentAuth = error?.config?.headers?.Authorization;
  const token = getToken();
  if (error?.response?.status === 401 && token && sentAuth === `Token ${token}`) {
    clearSession();
  }
  return Promise.reject(error);
});

export default apiClient;
