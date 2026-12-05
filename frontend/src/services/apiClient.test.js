import { AxiosError } from 'axios';
import { afterEach, describe, expect, it } from 'vitest';
import apiClient from './apiClient.js';
import { API_BASE_URL, API_TIMEOUT_MS } from './config.js';
import { clearSession, getSession, getToken, saveSession } from './session.js';

// Runs the real Axios request pipeline and returns the final config instead
// of sending anything over the network.
const capture = (config) =>
  apiClient.request({
    ...config,
    adapter: async (finalConfig) => ({
      data: finalConfig,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: finalConfig,
    }),
  });

describe('apiClient', () => {
  it('uses the base URL and timeout from config.js', () => {
    expect(apiClient.defaults.baseURL).toBe(API_BASE_URL);
    expect(apiClient.defaults.timeout).toBe(API_TIMEOUT_MS);
  });

  it('sends plain objects as JSON', async () => {
    const { data: config } = await capture({ method: 'post', url: '/exams/', data: { title: 'Django' } });

    expect(config.data).toBe('{"title":"Django"}');
    expect(config.headers.getContentType()).toMatch(/application\/json/);
  });

  it('keeps FormData untouched so the image is uploaded as multipart', async () => {
    const formData = new FormData();
    formData.append('name', 'Mouse');
    formData.append('image', new File(['png'], 'mouse.png', { type: 'image/png' }));

    const { data: config } = await capture({ method: 'post', url: '/products/', data: formData });

    expect(config.data).toBe(formData);
    expect(String(config.headers.getContentType() ?? '')).not.toMatch(/application\/json/);
  });
});

describe('apiClient session handling', () => {
  afterEach(() => clearSession());

  const respondWith = (status) => (finalConfig) =>
    Promise.reject(
      new AxiosError('Request failed', 'ERR_BAD_REQUEST', finalConfig, null, {
        status,
        statusText: '',
        data: {},
        headers: {},
        config: finalConfig,
      }),
    );

  it('sends no Authorization header without a session', async () => {
    const { data: config } = await capture({ method: 'get', url: '/products/' });
    expect(config.headers.Authorization).toBeUndefined();
  });

  it('sends the session token as "Authorization: Token <key>"', async () => {
    saveSession({ token: 'token-de-prueba', user: { username: 'comprador_prueba' } });

    const { data: config } = await capture({ method: 'get', url: '/auth/me/' });

    expect(config.headers.Authorization).toBe('Token token-de-prueba');
  });

  it('closes the session when a request with its token gets 401', async () => {
    saveSession({ token: 'token-vencido', user: { username: 'comprador_prueba' } });

    await expect(apiClient.get('/auth/me/', { adapter: respondWith(401) })).rejects.toMatchObject({
      response: { status: 401 },
    });

    expect(getSession()).toBeNull();
  });

  it('keeps the session on 403 (logged in, but without permission)', async () => {
    saveSession({ token: 'token-de-prueba', user: { username: 'comprador_prueba' } });

    await expect(apiClient.delete('/products/1/', { adapter: respondWith(403) })).rejects.toBeTruthy();

    expect(getToken()).toBe('token-de-prueba');
  });

  it('keeps a newer session when an old request answers 401', async () => {
    saveSession({ token: 'token-viejo', user: { username: 'comprador_prueba' } });
    const adapter = (finalConfig) => {
      // Another login happens while the request is in flight.
      saveSession({ token: 'token-nuevo', user: { username: 'comprador_prueba' } });
      return respondWith(401)(finalConfig);
    };

    await expect(apiClient.get('/auth/me/', { adapter })).rejects.toBeTruthy();

    expect(getToken()).toBe('token-nuevo');
  });
});
