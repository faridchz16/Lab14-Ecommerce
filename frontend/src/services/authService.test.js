import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from './apiClient.js';
import { authService } from './authService.js';

vi.mock('./apiClient.js', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const user = {
  id: 1,
  username: 'comprador',
  first_name: 'Ana',
  last_name: '',
  email: '',
  is_staff: false,
  is_profe: false,
};

describe('authService', () => {
  beforeEach(() => vi.resetAllMocks());

  it('logs in with username and password and returns token and user', async () => {
    apiClient.post.mockResolvedValue({ data: { token: 'abc', user } });

    const data = await authService.login({ username: 'comprador', password: 'secreto-de-prueba' });

    expect(apiClient.post).toHaveBeenCalledWith('/auth/login/', {
      username: 'comprador',
      password: 'secreto-de-prueba',
    });
    expect(data).toEqual({ token: 'abc', user });
  });

  it('propagates the API error of a failed login', async () => {
    const error = { response: { status: 401, data: { detail: 'Credenciales inválidas' } } };
    apiClient.post.mockRejectedValue(error);

    await expect(authService.login({ username: 'x', password: 'y' })).rejects.toBe(error);
  });

  it('logs out with a POST', async () => {
    apiClient.post.mockResolvedValue({ status: 204 });

    await expect(authService.logout()).resolves.toBeUndefined();
    expect(apiClient.post).toHaveBeenCalledWith('/auth/logout/');
  });

  it('gets the current user', async () => {
    apiClient.get.mockResolvedValue({ data: user });
    const controller = new AbortController();

    const data = await authService.me({ signal: controller.signal });

    expect(apiClient.get).toHaveBeenCalledWith('/auth/me/', { signal: controller.signal });
    expect(data).toEqual(user);
  });
});
