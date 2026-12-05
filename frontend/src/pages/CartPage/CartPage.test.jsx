import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CART_STORAGE_KEY, CartProvider } from '../../context/CartContext.jsx';
import CartPage from './CartPage.jsx';

const speaker = { productId: 5, name: 'Parlante Portátil', price: '189.90', image: 'http://x/parlante.png', stock: 4, quantity: 2 };
const cable = { productId: 8, name: 'Cable USB-C', price: '0.10', image: null, stock: 10, quantity: 3 };

const renderCart = (items = []) => {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items }));
  return render(
    <CartProvider>
      <MemoryRouter>
        <CartPage />
      </MemoryRouter>
    </CartProvider>,
  );
};

const line = (name) => screen.getByRole('link', { name }).closest('li');
const storedItems = () => JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)).items;
// "S/ 189.90" with any space the Intl formatter uses after the symbol.
const amount = (text) => new RegExp(`^S/\\s${text.replace('.', '\\.')}$`);

describe('CartPage', () => {
  it('shows the empty state with a link to the catalog', () => {
    renderCart();

    expect(screen.getByRole('heading', { name: 'Tu carrito está vacío' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el catálogo' })).toHaveAttribute('href', '/catalogo');
    expect(screen.queryByRole('list', { name: 'Productos en el carrito' })).not.toBeInTheDocument();
  });

  it('shows one line per product with image, name, unit price, quantity and subtotal', () => {
    renderCart([speaker, cable]);

    expect(within(screen.getByRole('list', { name: 'Productos en el carrito' })).getAllByRole('listitem')).toHaveLength(2);
    const speakerLine = line('Parlante Portátil');
    expect(within(speakerLine).getByRole('link', { name: 'Parlante Portátil' })).toHaveAttribute('href', '/catalogo/5');
    expect(speakerLine.querySelector('img')).toHaveAttribute('src', 'http://x/parlante.png');
    expect(within(speakerLine).getByText(amount('189.90'))).toBeInTheDocument();
    expect(within(speakerLine).getByLabelText('Cantidad')).toHaveValue(2);
    expect(within(speakerLine).getByText('Máximo 4')).toBeInTheDocument();
    expect(screen.getByTestId('subtotal-5')).toHaveTextContent(amount('379.80'));
    expect(screen.getByTestId('subtotal-8')).toHaveTextContent(amount('0.30'));
  });

  it('calculates the total and the units', () => {
    renderCart([speaker, cable]);

    expect(screen.getByTestId('cart-total')).toHaveTextContent(amount('380.10'));
    expect(screen.getByText('Unidades').nextSibling).toHaveTextContent('5');
  });

  it('warns that the total is provisional and confirmed by the server', () => {
    renderCart([speaker]);

    const notice = screen.getByRole('note');
    expect(notice).toHaveTextContent('PROVISIONAL');
    expect(notice).toHaveTextContent(/servidor .* confirma el total definitivo al crear el pedido/);
  });

  it('edits the quantity by typing and recalculates subtotal and total', async () => {
    renderCart([speaker, cable]);
    const input = within(line('Parlante Portátil')).getByLabelText('Cantidad');

    await userEvent.clear(input);
    expect(input).toHaveValue(null); // empty while typing, cart unchanged
    expect(storedItems()[0].quantity).toBe(2);
    await userEvent.type(input, '3');

    expect(input).toHaveValue(3);
    expect(screen.getByTestId('subtotal-5')).toHaveTextContent(amount('569.70'));
    expect(screen.getByTestId('cart-total')).toHaveTextContent(amount('570.00'));
    expect(storedItems()[0].quantity).toBe(3);
  });

  it('does not go over the stock when typing', () => {
    renderCart([speaker]);
    const input = screen.getByLabelText('Cantidad');

    fireEvent.change(input, { target: { value: '50' } });

    expect(input).toHaveValue(4);
    expect(storedItems()[0].quantity).toBe(4);
  });

  it('restores the quantity if the field is left empty', async () => {
    renderCart([speaker]);
    const input = screen.getByLabelText('Cantidad');

    await userEvent.clear(input);
    await userEvent.tab();

    expect(input).toHaveValue(2);
  });

  it('changes the quantity with − and + within 1 and the stock', async () => {
    renderCart([{ ...speaker, quantity: 1 }]);
    const minus = screen.getByRole('button', { name: 'Quitar una unidad de Parlante Portátil' });
    const plus = screen.getByRole('button', { name: 'Agregar una unidad de Parlante Portátil' });

    expect(minus).toBeDisabled();
    for (let i = 0; i < 3; i += 1) {
      await userEvent.click(plus);
    }
    expect(screen.getByLabelText('Cantidad')).toHaveValue(4);
    expect(plus).toBeDisabled();

    await userEvent.click(minus);
    expect(screen.getByLabelText('Cantidad')).toHaveValue(3);
  });

  it('removes a line and shows the empty state after the last one', async () => {
    renderCart([speaker, cable]);

    await userEvent.click(screen.getByRole('button', { name: 'Quitar Parlante Portátil del carrito' }));
    expect(screen.queryByRole('link', { name: 'Parlante Portátil' })).not.toBeInTheDocument();
    expect(screen.getByTestId('cart-total')).toHaveTextContent(amount('0.30'));

    await userEvent.click(screen.getByRole('button', { name: 'Quitar Cable USB-C del carrito' }));
    expect(screen.getByRole('heading', { name: 'Tu carrito está vacío' })).toBeInTheDocument();
    expect(storedItems()).toEqual([]);
  });

  it('empties the whole cart', async () => {
    renderCart([speaker, cable]);

    await userEvent.click(screen.getByRole('button', { name: 'Vaciar carrito' }));

    expect(screen.getByRole('heading', { name: 'Tu carrito está vacío' })).toBeInTheDocument();
  });
});
