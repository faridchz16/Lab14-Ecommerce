import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import { CART_STORAGE_KEY } from './context/CartContext.jsx';
import { authService } from './services/authService.js';
import { categoryService } from './services/categoryService.js';
import { orderService } from './services/orderService.js';
import { productService } from './services/productService.js';
import { clearSession, saveSession } from './services/session.js';
import { BUYER, PROFE } from './test/authTestUtils.jsx';

vi.mock('./services/authService.js', () => ({
  authService: { login: vi.fn(), logout: vi.fn(), me: vi.fn() },
}));
vi.mock('./services/productService.js', () => ({
  productService: { list: vi.fn(), get: vi.fn(), remove: vi.fn() },
}));
vi.mock('./services/categoryService.js', () => ({
  categoryService: { listAll: vi.fn() },
}));
vi.mock('./services/orderService.js', () => ({
  orderService: { create: vi.fn(), list: vi.fn() },
}));

const audio = { id: 3, name: 'Audio', slug: 'audio', description: '', product_count: 1 };
const speaker = {
  id: 5,
  name: 'Parlante Portátil',
  description: 'Bluetooth 5.3',
  price: '189.90',
  stock: 20,
  image: null,
  created_at: '2026-11-26T10:00:00Z',
  category: audio,
};

const renderApp = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
    </MemoryRouter>,
  );

const loginAs = (user) => {
  saveSession({ token: 'token-de-prueba', user });
  authService.me.mockResolvedValue(user);
};

describe('Store routes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    categoryService.listAll.mockResolvedValue([audio]);
    productService.list.mockResolvedValue({ count: 1, next: null, previous: null, results: [speaker] });
    productService.get.mockResolvedValue(speaker);
    orderService.list.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
  });
  afterEach(() => clearSession());

  it('opens the catalog at /', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Catálogo' })).toBeInTheDocument();
  });

  it('shows Catálogo, Carrito, Mis pedidos and keeps Exámenes in the header', () => {
    renderApp('/catalogo');
    const links = ['Catálogo', 'Carrito, 0 unidades', 'Mis pedidos', 'Exámenes'].map((name) =>
      screen.getByRole('link', { name }).getAttribute('href'),
    );
    expect(links).toEqual(['/catalogo', '/carrito', '/mis-pedidos', '/exams']);
  });

  it('goes from a catalog card to its detail page', async () => {
    renderApp('/catalogo');
    await userEvent.click(await screen.findByRole('link', { name: 'Parlante Portátil' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Parlante Portátil' })).toBeInTheDocument();
    expect(productService.get).toHaveBeenCalledWith('5', expect.anything());
  });

  it.each([
    ['/carrito', 'Carrito'],
    ['/ingresar', 'Ingresar'],
  ])('keeps %s public', (path, heading) => {
    renderApp(path);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });

  it('keeps the lab 12 quizzes reachable', () => {
    renderApp('/exams/new');
    expect(screen.getByRole('heading', { level: 1, name: /examen/i })).toBeInTheDocument();
  });

  describe('protected routes', () => {
    it('sends an anonymous visitor of /mis-pedidos to the login and back after logging in', async () => {
      authService.login.mockResolvedValue({ token: 'token-de-prueba', user: BUYER });
      renderApp('/mis-pedidos');

      expect(screen.getByRole('heading', { level: 1, name: 'Ingresar' })).toBeInTheDocument();
      await userEvent.type(screen.getByLabelText('Usuario'), BUYER.username);
      await userEvent.type(screen.getByLabelText('Contraseña'), 'clave-inventada');
      await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'Mis pedidos' })).toBeInTheDocument();
      expect(screen.getByText('Hola, Ana')).toBeInTheDocument();
    });

    it('shows /mis-pedidos to a logged-in buyer', () => {
      loginAs(BUYER);
      renderApp('/mis-pedidos');
      expect(screen.getByRole('heading', { level: 1, name: 'Mis pedidos' })).toBeInTheDocument();
    });

    it('sends an anonymous visitor of /catalogo/nuevo to the login', () => {
      renderApp('/catalogo/nuevo');
      expect(screen.getByRole('heading', { level: 1, name: 'Ingresar' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Nuevo producto' })).not.toBeInTheDocument();
    });

    it.each(['/catalogo/nuevo', '/catalogo/5/editar'])('blocks a buyer from %s', (path) => {
      loginAs(BUYER);
      renderApp(path);

      expect(screen.getByRole('alert')).toHaveTextContent('No tienes permiso para esta pantalla');
      expect(productService.get).not.toHaveBeenCalled();
    });

    it('lets profe open the edit form', async () => {
      loginAs(PROFE);
      renderApp('/catalogo/5/editar');

      expect(screen.getByRole('heading', { level: 1, name: 'Editar producto' })).toBeInTheDocument();
      expect(await screen.findByDisplayValue('Parlante Portátil')).toBeInTheDocument();
    });

    it('closes protected screens when the user logs out', async () => {
      loginAs(BUYER);
      authService.logout.mockResolvedValue(undefined);
      renderApp('/mis-pedidos');

      await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'Ingresar' })).toBeInTheDocument();
    });
  });

  describe('one cart for every screen', () => {
    const cartLink = (units) =>
      screen.getByRole('link', { name: units === 1 ? 'Carrito, 1 unidad' : `Carrito, ${units} unidades` });

    it('adds from the card and the detail, and the header counts every unit', async () => {
      renderApp('/catalogo');

      await userEvent.click(await screen.findByRole('button', { name: 'Agregar al carrito: Parlante Portátil' }));
      expect(cartLink(1)).toBeInTheDocument();
      expect(screen.getByText('En el carrito: 1')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('link', { name: 'Parlante Portátil' }));
      expect(await screen.findByText('En el carrito: 1 unidad.')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Agregar al carrito' }));
      expect(cartLink(2)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('link', { name: /Volver al catálogo/ }));
      expect(await screen.findByText('En el carrito: 2')).toBeInTheDocument();
      expect(cartLink(2)).toBeInTheDocument();
    });

    it('restores the stored cart when the app loads', () => {
      window.localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({
          items: [{ productId: 5, name: 'Parlante Portátil', price: '189.90', image: null, stock: 20, quantity: 3 }],
        }),
      );
      renderApp('/exams');
      expect(cartLink(3)).toBeInTheDocument();
    });
  });

  describe('checkout', () => {
    const cartLink = (units) =>
      screen.getByRole('link', { name: units === 1 ? 'Carrito, 1 unidad' : `Carrito, ${units} unidades` });

    it('adds, logs in from the cart, confirms and lands on Mis pedidos with the server total', async () => {
      authService.login.mockResolvedValue({ token: 'token-de-prueba', user: BUYER });
      orderService.create.mockResolvedValue({ id: 77, total: '189.90', status: 'pending', items: [] });
      renderApp('/catalogo');

      await userEvent.click(await screen.findByRole('button', { name: 'Agregar al carrito: Parlante Portátil' }));
      await userEvent.click(cartLink(1));
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

      // No session: login first, then back to the cart with the same contents.
      await userEvent.type(screen.getByLabelText('Usuario'), BUYER.username);
      await userEvent.type(screen.getByLabelText('Contraseña'), 'clave-inventada');
      await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
      expect(await screen.findByRole('heading', { level: 1, name: 'Carrito' })).toBeInTheDocument();
      expect(cartLink(1)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'Mis pedidos' })).toBeInTheDocument();
      expect(screen.getByText(/Pedido/).closest('[role="status"]')).toHaveTextContent('Pedido #77 creado');
      expect(orderService.create).toHaveBeenCalledWith([expect.objectContaining({ productId: 5, quantity: 1 })]);
      expect(cartLink(0)).toBeInTheDocument();
    });

    it('empties the cart when the user clicks Salir', async () => {
      loginAs(BUYER);
      authService.logout.mockResolvedValue(undefined);
      window.localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({
          items: [{ productId: 5, name: 'Parlante Portátil', price: '189.90', image: null, stock: 20, quantity: 2 }],
        }),
      );
      renderApp('/carrito');
      expect(cartLink(2)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

      expect(await screen.findByRole('link', { name: 'Ingresar' })).toBeInTheDocument();
      expect(cartLink(0)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Tu carrito está vacío' })).toBeInTheDocument();
      expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)).items).toEqual([]);
    });
  });
});
