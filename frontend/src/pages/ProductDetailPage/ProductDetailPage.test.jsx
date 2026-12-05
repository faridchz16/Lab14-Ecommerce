import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { productService } from '../../services/productService.js';
import { BUYER, FakeAuthProvider, PROFE } from '../../test/authTestUtils.jsx';
import { CART_STORAGE_KEY, CartProvider } from '../../context/CartContext.jsx';
import ProductDetailPage from './ProductDetailPage.jsx';

vi.mock('../../services/productService.js', () => ({
  productService: { get: vi.fn() },
}));

const audio = { id: 3, name: 'Audio', slug: 'audio', description: '', product_count: 2 };
const speaker = {
  id: 5,
  name: 'Parlante Portátil',
  description: 'Bluetooth 5.3 y 12 horas de batería.',
  price: '189.90',
  stock: 2,
  image: 'http://127.0.0.1:8000/media/products/parlante.png',
  created_at: '2026-11-26T10:00:00Z',
  category: audio,
};

const renderDetail = ({ user = BUYER, id = '5' } = {}) =>
  render(
    <FakeAuthProvider user={user}>
      <CartProvider>
        <MemoryRouter initialEntries={[`/catalogo/${id}`]}>
          <Routes>
            <Route path="/catalogo/:id" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </CartProvider>
    </FakeAuthProvider>,
  );

describe('ProductDetailPage', () => {
  beforeEach(() => vi.resetAllMocks());

  it('loads the product of the URL and shows every field', async () => {
    productService.get.mockResolvedValue(speaker);
    renderDetail();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando producto…');
    expect(await screen.findByRole('heading', { level: 1, name: 'Parlante Portátil' })).toBeInTheDocument();
    expect(productService.get).toHaveBeenCalledWith('5', expect.anything());
    expect(screen.getByRole('img', { name: 'Parlante Portátil' })).toHaveAttribute('src', speaker.image);
    expect(screen.getByText('Bluetooth 5.3 y 12 horas de batería.')).toBeInTheDocument();
    expect(screen.getByText(/^S\/\s189\.90$/)).toBeInTheDocument();
    expect(screen.getByText('Últimas 2 unidades')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Audio' })).toHaveAttribute('href', '/catalogo?categoria=audio');
  });

  it('adds the product to the cart up to the available stock', async () => {
    productService.get.mockResolvedValue(speaker); // stock 2
    renderDetail();
    const button = await screen.findByRole('button', { name: 'Agregar al carrito' });

    await userEvent.click(button);
    expect(screen.getByText('En el carrito: 1 unidad.')).toBeInTheDocument();

    await userEvent.click(button);
    expect(screen.getByText('Tienes en el carrito las 2 unidades disponibles.')).toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)).items).toEqual([
      expect.objectContaining({ productId: 5, quantity: 2, price: '189.90', stock: 2 }),
    ]);
  });

  it('disables "Agregar al carrito" when the product is sold out', async () => {
    productService.get.mockResolvedValue({ ...speaker, stock: 0 });
    renderDetail();

    expect(await screen.findByText('Agotado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar al carrito' })).toBeDisabled();
  });

  it('shows Editar only to profe or staff', async () => {
    productService.get.mockResolvedValue(speaker);
    const { unmount } = renderDetail({ user: BUYER });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument();
    unmount();

    renderDetail({ user: PROFE });
    expect(await screen.findByRole('link', { name: 'Editar' })).toHaveAttribute('href', '/catalogo/5/editar');
  });

  it('explains a missing product and retries', async () => {
    productService.get.mockRejectedValueOnce({ response: { status: 404, data: { detail: 'No encontrado.' } } });
    productService.get.mockResolvedValueOnce(speaker);
    renderDetail({ id: '99' });

    expect(await screen.findByRole('alert')).toHaveTextContent('El recurso ya no existe');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Parlante Portátil' })).toBeInTheDocument();
  });
});
