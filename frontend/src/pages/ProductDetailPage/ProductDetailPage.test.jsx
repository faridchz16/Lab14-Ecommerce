import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { productService } from '../../services/productService.js';
import { BUYER, FakeAuthProvider, PROFE } from '../../test/authTestUtils.jsx';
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

const renderDetail = ({ user = BUYER, onAddToCart, id = '5' } = {}) =>
  render(
    <FakeAuthProvider user={user}>
      <MemoryRouter initialEntries={[`/catalogo/${id}`]}>
        <Routes>
          <Route path="/catalogo/:id" element={<ProductDetailPage onAddToCart={onAddToCart} />} />
        </Routes>
      </MemoryRouter>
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

  it('adds the product to the cart with the button', async () => {
    productService.get.mockResolvedValue(speaker);
    const onAddToCart = vi.fn();
    renderDetail({ onAddToCart });

    await userEvent.click(await screen.findByRole('button', { name: 'Agregar al carrito' }));

    expect(onAddToCart).toHaveBeenCalledWith(speaker);
  });

  it('disables "Agregar al carrito" when the product is sold out', async () => {
    productService.get.mockResolvedValue({ ...speaker, stock: 0 });
    renderDetail({ onAddToCart: vi.fn() });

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
