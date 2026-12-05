import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../context/AuthContext.jsx';
import { authService } from '../../services/authService.js';
import { clearSession, getSession, saveSession, SESSION_STORAGE_KEY } from '../../services/session.js';
import LoginPage from './LoginPage.jsx';

vi.mock('../../services/authService.js', () => ({
  authService: { login: vi.fn(), logout: vi.fn(), me: vi.fn() },
}));

// Invented test-only values: they never reach a real server.
const USERNAME = 'comprador_prueba';
const PASSWORD = 'clave-inventada';
const session = { token: 'token-prueba', user: { id: 1, username: USERNAME, is_staff: false, is_profe: false } };

function CurrentPath() {
  const location = useLocation();
  return <p data-testid="path">{`${location.pathname}${location.search}`}</p>;
}

const renderLogin = (entry = '/ingresar') =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/ingresar" element={<LoginPage />} />
          <Route path="*" element={<CurrentPath />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const fillAndSubmit = async (username = USERNAME, password = PASSWORD) => {
  if (username) await userEvent.type(screen.getByLabelText('Usuario'), username);
  if (password) await userEvent.type(screen.getByLabelText('Contraseña'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
};

describe('LoginPage', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => clearSession());

  it('is a controlled form with a password input', async () => {
    renderLogin();
    const username = screen.getByLabelText('Usuario');
    await userEvent.type(username, 'ana');
    expect(username).toHaveValue('ana');
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password');
  });

  it('sends the credentials, stores the session and goes to the catalog by default', async () => {
    authService.login.mockResolvedValue(session);
    renderLogin();

    await fillAndSubmit();

    expect(authService.login).toHaveBeenCalledWith({ username: USERNAME, password: PASSWORD });
    expect(await screen.findByTestId('path')).toHaveTextContent('/catalogo');
    expect(getSession()).toEqual(session);
    expect(JSON.parse(window.localStorage.getItem(SESSION_STORAGE_KEY))).toEqual(session);
  });

  it('sends an already logged-in user straight to ?next=', async () => {
    saveSession(session);
    authService.me.mockResolvedValue(session.user);
    renderLogin('/ingresar?next=/exams');

    expect(await screen.findByTestId('path')).toHaveTextContent('/exams');
  });

  it('returns to the page given in ?next=', async () => {
    authService.login.mockResolvedValue(session);
    renderLogin(`/ingresar?next=${encodeURIComponent('/catalogo?categoria=audio')}`);

    await fillAndSubmit();

    expect(await screen.findByTestId('path')).toHaveTextContent('/catalogo?categoria=audio');
  });

  it('ignores an external ?next= address', async () => {
    authService.login.mockResolvedValue(session);
    renderLogin('/ingresar?next=https://evil.example');

    await fillAndSubmit();

    expect(await screen.findByTestId('path')).toHaveTextContent(/^\/catalogo$/);
  });

  it('disables the button while the request is in flight', async () => {
    let resolveLogin;
    authService.login.mockReturnValue(new Promise((resolve) => (resolveLogin = resolve)));
    renderLogin();

    await fillAndSubmit();

    const button = screen.getByRole('button', { name: 'Ingresando…' });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(authService.login).toHaveBeenCalledTimes(1);

    resolveLogin(session);
    expect(await screen.findByTestId('path')).toBeInTheDocument();
  });

  it('shows the API message for wrong credentials and enables the button again', async () => {
    authService.login.mockRejectedValue({
      response: { status: 401, data: { detail: 'Usuario o contraseña incorrectos, o la cuenta está desactivada.' } },
    });
    renderLogin();

    await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos');
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
    expect(screen.queryByTestId('path')).not.toBeInTheDocument();
  });

  it('shows the field errors returned for empty fields', async () => {
    authService.login.mockRejectedValue({
      response: {
        status: 400,
        data: { username: ['Este campo no puede estar en blanco.'], password: ['Este campo no puede estar en blanco.'] },
      },
    });
    renderLogin();

    await fillAndSubmit('', '');

    expect(authService.login).toHaveBeenCalledWith({ username: '', password: '' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Completa el usuario y la contraseña.');
    expect(screen.getAllByText('Este campo no puede estar en blanco.')).toHaveLength(2);
    expect(screen.getByLabelText('Usuario')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('aria-invalid', 'true');
  });

  it('explains that the server is down', async () => {
    authService.login.mockRejectedValue({ code: 'ERR_NETWORK' });
    renderLogin();

    await fillAndSubmit();

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con la API');
  });
});
