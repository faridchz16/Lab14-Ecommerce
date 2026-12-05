import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { orderService } from '../../services/orderService.js';
import MyOrdersPage from './MyOrdersPage.jsx';

vi.mock('../../services/orderService.js', () => ({
  orderService: { list: vi.fn(), create: vi.fn() },
}));

const pending = () => new Promise(() => {});
// "S/ 189.90" with any space the Intl formatter uses after the symbol.
const amount = (text) => new RegExp(`S/\\s${text.replace('.', '\\.')}`);

const order = (id, overrides = {}) => ({
  id,
  created_at: '2026-12-04T15:30:00Z',
  status: 'pending',
  status_display: 'Pendiente',
  total: '380.10',
  items: [
    { id: id * 10, product: { id: 5, name: 'Parlante Portátil', image: null }, quantity: 2, unit_price: '189.90', subtotal: '379.80' },
    { id: id * 10 + 1, product: { id: 8, name: 'Cable USB-C', image: null }, quantity: 3, unit_price: '0.10', subtotal: '0.30' },
  ],
  ...overrides,
});
const pageOf = (results, { count = results.length, next = null, previous = null } = {}) => ({
  count,
  next,
  previous,
  results,
});

function LocationDisplay() {
  const location = useLocation();
  return <span data-testid="location">{`${location.pathname}${location.search}`}</span>;
}

const renderPage = (entry = '/mis-pedidos') =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <MyOrdersPage />
      <LocationDisplay />
    </MemoryRouter>,
  );

describe('MyOrdersPage', () => {
  beforeEach(() => vi.resetAllMocks());

  it('shows the loading state', () => {
    orderService.list.mockReturnValue(pending());
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando pedidos…');
  });

  it('lists the orders with date, status, lines and total', async () => {
    orderService.list.mockResolvedValue(pageOf([order(12), order(11, { status: 'shipped', status_display: 'Enviado', total: '0.30' })]));
    renderPage();

    const card = await screen.findByRole('article', { name: 'Pedido #12' });
    expect(within(card).getByText('Pendiente')).toBeInTheDocument();
    expect(within(card).getByText(/2026/)).toHaveAttribute('dateTime', '2026-12-04T15:30:00Z');
    const rows = within(card).getAllByRole('row');
    // header + 2 lines + total
    expect(rows).toHaveLength(4);
    expect(within(rows[1]).getByRole('link', { name: 'Parlante Portátil' })).toHaveAttribute('href', '/catalogo/5');
    expect(rows[1]).toHaveTextContent('2');
    expect(rows[1]).toHaveTextContent(amount('189.90'));
    expect(rows[1]).toHaveTextContent(amount('379.80'));
    expect(screen.getByTestId('order-total-12')).toHaveTextContent(amount('380.10'));
    expect(within(screen.getByRole('article', { name: 'Pedido #11' })).getByText('Enviado')).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    orderService.list.mockResolvedValue(pageOf([]));
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Todavía no tienes pedidos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al catálogo' })).toHaveAttribute('href', '/catalogo');
  });

  it('explains the error and retries', async () => {
    orderService.list.mockRejectedValueOnce({ code: 'ERR_NETWORK' });
    orderService.list.mockResolvedValueOnce(pageOf([order(3)]));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con la API');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('article', { name: 'Pedido #3' })).toBeInTheDocument();
    expect(orderService.list).toHaveBeenCalledTimes(2);
  });

  it('shows the order just created with the total confirmed by the server', async () => {
    orderService.list.mockResolvedValue(pageOf([order(42)]));
    render(
      <MemoryRouter initialEntries={[{ pathname: '/mis-pedidos', state: { createdOrder: { id: 42, total: '380.10' } } }]}>
        <MyOrdersPage />
      </MemoryRouter>,
    );

    // While the list loads there are two status regions: the notice and "Cargando".
    const notice = screen.getByText(/creado\. Total confirmado por el servidor/).closest('[role="status"]');
    expect(notice).toHaveTextContent('Pedido #42 creado');
    expect(notice).toHaveTextContent(amount('380.10'));
    await screen.findByRole('article', { name: 'Pedido #42' });

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByText(/Pedido #42 creado/)).not.toBeInTheDocument();
  });

  it('paginates with ?page= in the URL', async () => {
    orderService.list.mockResolvedValue(pageOf([order(1)], { count: 15, next: 'http://x/?page=2' }));
    renderPage();
    await screen.findByRole('article', { name: 'Pedido #1' });

    await userEvent.click(screen.getByRole('button', { name: /Siguiente/ }));

    expect(screen.getByTestId('location')).toHaveTextContent('/mis-pedidos?page=2');
    expect(orderService.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
  });
});
