import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CART_STORAGE_KEY, CartProvider } from '../../context/CartContext.jsx';
import { orderService } from '../../services/orderService.js';
import { BUYER, FakeAuthProvider } from '../../test/authTestUtils.jsx';
import CartPage from './CartPage.jsx';

vi.mock('../../services/orderService.js', () => ({
  orderService: { create: vi.fn(), list: vi.fn() },
}));

const speaker = { productId: 5, name: 'Parlante Portátil', price: '189.90', image: 'http://x/parlante.png', stock: 4, quantity: 2 };
const cable = { productId: 8, name: 'Cable USB-C', price: '0.10', image: null, stock: 10, quantity: 3 };

function Probe() {
  const location = useLocation();
  return (
    <p data-testid="probe">
      {`${location.pathname}${location.search}`}|{JSON.stringify(location.state)}
    </p>
  );
}

const renderCart = (items = [], user = BUYER) => {
  window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ items }));
  return render(
    <FakeAuthProvider user={user}>
      <CartProvider>
        <MemoryRouter initialEntries={['/carrito']}>
          <Routes>
            <Route path="/carrito" element={<CartPage />} />
            <Route path="*" element={<Probe />} />
          </Routes>
        </MemoryRouter>
      </CartProvider>
    </FakeAuthProvider>,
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

describe('CartPage confirm order', () => {
  beforeEach(() => vi.resetAllMocks());

  const confirm = () => userEvent.click(screen.getByRole('button', { name: 'Confirmar pedido' }));

  it('sends a visitor without session to /ingresar?next=/carrito and keeps the cart', async () => {
    renderCart([speaker], null);
    expect(screen.getByText(/Te pediremos ingresar/)).toBeInTheDocument();

    await confirm();

    expect(screen.getByTestId('probe')).toHaveTextContent('/ingresar?next=%2Fcarrito');
    expect(orderService.create).not.toHaveBeenCalled();
    expect(storedItems()).toHaveLength(1);
  });

  it('sends the lines, empties the cart and opens /mis-pedidos with the confirmed order', async () => {
    orderService.create.mockResolvedValue({ id: 42, total: '380.10', status: 'pending', items: [] });
    renderCart([speaker, cable]);

    await confirm();

    expect(orderService.create).toHaveBeenCalledWith([
      expect.objectContaining({ productId: 5, quantity: 2 }),
      expect.objectContaining({ productId: 8, quantity: 3 }),
    ]);
    const probe = await screen.findByTestId('probe');
    expect(probe).toHaveTextContent('/mis-pedidos');
    expect(probe).toHaveTextContent('"createdOrder":{"id":42,"total":"380.10"}');
    expect(storedItems()).toEqual([]);
  });

  it('disables the button while the order is being sent', async () => {
    let resolve;
    orderService.create.mockReturnValue(new Promise((done) => (resolve = done)));
    renderCart([speaker]);

    await confirm();

    expect(screen.getByRole('button', { name: 'Enviando pedido…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Quitar Parlante Portátil del carrito' })).toBeDisabled();
    resolve({ id: 1, total: '379.80' });
    expect(await screen.findByTestId('probe')).toBeInTheDocument();
  });

  it('shows the 409 messages per product and keeps the cart', async () => {
    orderService.create.mockRejectedValue({
      response: {
        status: 409,
        data: {
          detail: 'No hay existencias suficientes para completar el pedido.',
          items: [{ product_id: 5, requested: 2, available: 1, message: 'Solo queda 1 unidad de Parlante Portátil.' }],
        },
      },
    });
    renderCart([speaker, cable]);

    await confirm();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se creó el pedido.');
    expect(alert).toHaveTextContent('No hay existencias suficientes para completar el pedido.');
    expect(alert).toHaveTextContent('Solo queda 1 unidad de Parlante Portátil.');
    // The message also appears on the affected line.
    expect(within(line('Parlante Portátil')).getByText('Solo queda 1 unidad de Parlante Portátil.')).toBeInTheDocument();
    expect(within(line('Parlante Portátil')).getByLabelText('Cantidad')).toHaveAttribute('aria-invalid', 'true');
    expect(storedItems()).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled();
    expect(screen.queryByTestId('probe')).not.toBeInTheDocument();
  });

  it('hides the 409 messages once the cart is edited', async () => {
    orderService.create.mockRejectedValue({
      response: { status: 409, data: { detail: 'Sin stock.', items: [{ product_id: 5, message: 'Solo queda 1 unidad de Parlante Portátil.' }] } },
    });
    renderCart([speaker]);
    await confirm();
    await screen.findByRole('alert');

    await userEvent.click(screen.getByRole('button', { name: 'Quitar una unidad de Parlante Portátil' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains a connection error and keeps the cart', async () => {
    orderService.create.mockRejectedValue({ code: 'ERR_NETWORK' });
    renderCart([speaker]);

    await confirm();

    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor de Django no responde');
    expect(storedItems()).toHaveLength(1);
  });

  it('asks to log in again when the session expired (401)', async () => {
    orderService.create.mockRejectedValue({ response: { status: 401, data: { detail: 'Token inválido.' } } });
    renderCart([speaker]);

    await confirm();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Tu sesión terminó');
    expect(within(alert).getByRole('link', { name: 'Ingresar' })).toHaveAttribute('href', '/ingresar?next=%2Fcarrito');
  });
});
