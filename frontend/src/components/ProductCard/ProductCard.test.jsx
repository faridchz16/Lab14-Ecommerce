import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import ProductCard from './ProductCard.jsx';

const baseProduct = {
  id: 4,
  name: 'Teclado Mecánico',
  description: 'Switches rojos',
  price: '249.00',
  stock: 15,
  image: 'http://127.0.0.1:8000/media/products/teclado-mecanico.png',
  category: { id: 2, name: 'Accesorios', slug: 'accesorios', description: '', product_count: 3 },
};

const renderCard = (overrides = {}) =>
  render(
    <MemoryRouter>
      <ProductCard product={{ ...baseProduct, ...overrides }} />
    </MemoryRouter>,
  );

describe('ProductCard', () => {
  it('shows image, name, category and price in soles', () => {
    renderCard();

    expect(screen.getByRole('article', { name: 'Teclado Mecánico' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Teclado Mecánico' })).toHaveAttribute('src', baseProduct.image);
    expect(screen.getByText('Accesorios')).toBeInTheDocument();
    expect(screen.getByText(/^S\/\s249\.00$/)).toBeInTheDocument();
  });

  it.each([
    [15, '15 unidades disponibles'],
    [3, 'Últimas 3 unidades'],
    [1, 'Últimas 1 unidad'],
    [0, 'Agotado'],
  ])('describes a stock of %i as "%s"', (stock, text) => {
    renderCard({ stock });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('shows a placeholder when the product has no image', () => {
    renderCard({ image: null });
    expect(screen.getByRole('img', { name: 'Teclado Mecánico (sin imagen)' })).toHaveTextContent('T');
  });

  it('links the name to the product detail', () => {
    renderCard();
    expect(screen.getByRole('link', { name: 'Teclado Mecánico' })).toHaveAttribute('href', '/catalogo/4');
  });

  describe('add to cart', () => {
    const renderWithCart = (props, overrides = {}) =>
      render(
        <MemoryRouter>
          <ProductCard product={{ ...baseProduct, ...overrides }} {...props} />
        </MemoryRouter>,
      );

    it('calls onAddToCart with the product', async () => {
      const onAddToCart = vi.fn();
      renderWithCart({ onAddToCart });

      await userEvent.click(screen.getByRole('button', { name: 'Agregar al carrito: Teclado Mecánico' }));

      expect(onAddToCart).toHaveBeenCalledWith(baseProduct);
    });

    it('shows how many units are already in the cart', () => {
      renderWithCart({ onAddToCart: vi.fn(), cartQuantity: 2 });
      expect(screen.getByRole('status')).toHaveTextContent('En el carrito: 2');
    });

    it('disables the button at the stock limit', () => {
      renderWithCart({ onAddToCart: vi.fn(), cartQuantity: 15 });
      expect(screen.getByRole('button', { name: /^Agregar al carrito/ })).toBeDisabled();
      expect(screen.getByRole('status')).toHaveTextContent('En el carrito: 15 (máximo)');
    });

    it('disables the button when the product is sold out', () => {
      renderWithCart({ onAddToCart: vi.fn() }, { stock: 0 });
      expect(screen.getByRole('button', { name: /^Agregar al carrito/ })).toBeDisabled();
    });
  });

  it('has no actions unless they are requested', () => {
    renderCard();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Editar/ })).not.toBeInTheDocument();
  });

  describe('with actions', () => {
    const renderWithActions = (props = {}) => {
      const onDelete = vi.fn();
      render(
        <MemoryRouter>
          <ProductCard product={baseProduct} editPath="/catalogo/4/editar" onDelete={onDelete} {...props} />
        </MemoryRouter>,
      );
      return { onDelete };
    };

    it('links to the edit page and deletes after confirming', async () => {
      const user = userEvent.setup();
      const { onDelete } = renderWithActions();

      expect(screen.getByRole('link', { name: 'Editar Teclado Mecánico' })).toHaveAttribute('href', '/catalogo/4/editar');
      await user.click(screen.getByRole('button', { name: 'Eliminar Teclado Mecánico' }));
      expect(onDelete).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Confirmar eliminación de Teclado Mecánico' }));

      expect(onDelete).toHaveBeenCalledWith(baseProduct);
    });

    it('locks the actions while deleting', () => {
      renderWithActions({ isDeleting: true });

      expect(screen.getByRole('button', { name: 'Eliminando…' })).toBeDisabled();
      expect(screen.getByRole('link', { name: 'Editar Teclado Mecánico' })).toHaveAttribute('aria-disabled', 'true');
    });

    it('explains a failed delete inside the card', () => {
      renderWithActions({
        deleteError: { kind: 'auth', title: 'No tienes permiso para esta operación', message: 'Sin credenciales.', status: 401 },
      });

      expect(screen.getByRole('alert')).toHaveTextContent(
        'No se pudo eliminar. No tienes permiso para esta operación: Sin credenciales.',
      );
    });
  });
});
