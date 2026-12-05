import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { BUYER, FakeAuthProvider, PROFE, STAFF } from '../../test/authTestUtils.jsx';
import ProtectedRoute from './ProtectedRoute.jsx';

function LoginProbe() {
  const location = useLocation();
  return <p data-testid="login">{`${location.pathname}${location.search}`}</p>;
}

const renderAt = (entry, user, { requireManager = false, asLayout = false } = {}) =>
  render(
    <FakeAuthProvider user={user}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/ingresar" element={<LoginProbe />} />
          {asLayout ? (
            <Route element={<ProtectedRoute requireManager={requireManager} />}>
              <Route path="/privada" element={<p>Contenido privado</p>} />
            </Route>
          ) : (
            <Route
              path="/privada"
              element={
                <ProtectedRoute requireManager={requireManager}>
                  <p>Contenido privado</p>
                </ProtectedRoute>
              }
            />
          )}
        </Routes>
      </MemoryRouter>
    </FakeAuthProvider>,
  );

describe('ProtectedRoute', () => {
  it.each([false, true])('redirects to /ingresar?next= without a session (layout route: %s)', (asLayout) => {
    renderAt('/privada?pagina=2', null, { asLayout });

    expect(screen.queryByText('Contenido privado')).not.toBeInTheDocument();
    expect(screen.getByTestId('login')).toHaveTextContent(
      `/ingresar?next=${encodeURIComponent('/privada?pagina=2')}`,
    );
  });

  it.each([false, true])('shows the screen to any logged-in user (layout route: %s)', (asLayout) => {
    renderAt('/privada', BUYER, { asLayout });
    expect(screen.getByText('Contenido privado')).toBeInTheDocument();
  });

  it('explains the missing permission to a buyer on a manager screen', () => {
    renderAt('/privada', BUYER, { requireManager: true });

    expect(screen.queryByText('Contenido privado')).not.toBeInTheDocument();
    expect(screen.queryByTestId('login')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('No tienes permiso para esta pantalla');
    expect(screen.getByRole('link', { name: 'Volver al catálogo' })).toHaveAttribute('href', '/catalogo');
  });

  it('sends an anonymous visitor of a manager screen to the login first', () => {
    renderAt('/privada', null, { requireManager: true });
    expect(screen.getByTestId('login')).toHaveTextContent('/ingresar?next=%2Fprivada');
  });

  it.each([
    ['profe', PROFE],
    ['staff', STAFF],
  ])('lets %s into a manager screen', (_label, user) => {
    renderAt('/privada', user, { requireManager: true, asLayout: true });
    expect(screen.getByText('Contenido privado')).toBeInTheDocument();
  });
});
