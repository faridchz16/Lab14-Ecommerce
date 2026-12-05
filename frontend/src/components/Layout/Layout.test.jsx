import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BUYER, fakeAuth, FakeAuthProvider, STAFF } from '../../test/authTestUtils.jsx';
import { CartProvider } from '../../context/CartContext.jsx';
import Layout from './Layout.jsx';

const renderLayout = (auth, entry = '/catalogo?categoria=audio') =>
  render(
    <FakeAuthProvider value={auth}>
      <CartProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route element={<Layout />}>
              <Route path="*" element={<p>Contenido</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CartProvider>
    </FakeAuthProvider>,
  );

describe('Layout session menu', () => {
  it('shows Ingresar with the current page as ?next= when logged out', () => {
    renderLayout(fakeAuth(null));

    expect(screen.getByRole('link', { name: 'Ingresar' })).toHaveAttribute(
      'href',
      `/ingresar?next=${encodeURIComponent('/catalogo?categoria=audio')}`,
    );
    expect(screen.queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument();
  });

  it('does not nest ?next= when already on /ingresar', () => {
    renderLayout(fakeAuth(null), '/ingresar');
    expect(screen.getByRole('link', { name: 'Ingresar' })).toHaveAttribute('href', '/ingresar');
  });

  it('greets the user by first name and offers Salir', () => {
    renderLayout(fakeAuth(BUYER));

    expect(screen.getByText('Hola, Ana')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salir' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ingresar' })).not.toBeInTheDocument();
  });

  it('greets by username when there is no first name', () => {
    renderLayout(fakeAuth(STAFF));
    expect(screen.getByText('Hola, staff_prueba')).toBeInTheDocument();
  });

  it('calls logout from Salir', async () => {
    const logout = vi.fn().mockResolvedValue(undefined);
    renderLayout(fakeAuth(BUYER, { logout }));

    await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(logout).toHaveBeenCalledTimes(1);
  });
});
