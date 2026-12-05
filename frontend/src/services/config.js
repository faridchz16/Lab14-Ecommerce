// Single place where the API connection is configured. Components never write URLs.
export const API_BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000/api').replace(/\/+$/, '');

// Requests slower than this fail with a timeout error instead of hanging.
export const API_TIMEOUT_MS = 8000;
