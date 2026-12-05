import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.jsx';
import { authService } from '../../services/authService.js';
import { categoryService } from '../../services/categoryService.js';
import { productService } from '../../services/productService.js';
import { clearSession, saveSession } from '../../services/session.js';
import { CartProvider } from '../../context/CartContext.jsx';
import { BUYER, FakeAuthProvider, PROFE, STAFF } from '../../test/authTestUtils.jsx';
import CatalogPage from './CatalogPage.jsx';

vi.mock('../../services/authService.js', () => ({
  authService: { login: vi.fn(), logout: vi.fn(), me: vi.fn() },
}));
vi.mock('../../services/productService.js', () => ({
  productService: { list: vi.fn(), remove: vi.fn(), get: vi.fn() },
}));
vi.mock('../../services/categoryService.js', () => ({
  categoryService: { listAll: vi.fn() },
}));

// Names that do not exist in the app code: the filter must render what the API sends.
const cameras = { id: 7, name: 'Cámaras', slug: 'camaras', description: 'Fotos y video.', product_count: 4 };
const audio = { id: 3, name: 'Audio', slug: 'audio', description: '', product_count: 2 };
const drones = { id: 9, name: 'Drones', slug: 'drones', description: '', product_count: 0 };
const CATEGORIES = [audio, cameras, drones];

const product = (id, name, overrides = {}) => ({
  id,
  name,
  description: '',
  price: '399.00',
  stock: 12,
  image: `http://127.0.0.1:8000/media/products/${id}.png`,
  created_at: '2026-11-26T10:00:00Z',
  category: audio,
  ...overrides,
});
const pageOf = (results, { count = results.length, next = null, previous = null } = {}) => ({
  count,
  next,
  previous,
  results,
});

// Never settles: keeps a request in its loading state.
const pending = () => new Promise(() => {});

function LocationDisplay() {
  const location = useLocation();
  return <span data-testid="location">{`${location.pathname}${location.search}`}</span>;
}

// Most tests act as a profe user, who sees every catalog action.
const renderPage = (entry = '/catalogo', user = PROFE) =>
  render(
    <FakeAuthProvider user={user}>
      <CartProvider>
        <MemoryRouter initialEntries={[entry]}>
          <CatalogPage />
          <LocationDisplay />
        </MemoryRouter>
      </CartProvider>
    </FakeAuthProvider>,
  );

const currentUrl = () => screen.getByTestId('location').textContent;
const lastProductQuery = () => productService.list.mock.calls.at(-1)[0];
const filter = () => screen.getByRole('navigation', { name: 'Filtrar por categoría' });
const filterButton = (name) => within(filter()).getByRole('button', { name: new RegExp(`^${name}`) });

describe('CatalogPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    categoryService.listAll.mockResolvedValue(CATEGORIES);
  });

  it('shows the skeleton while the products load', () => {
    productService.list.mockReturnValue(pending());
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando productos…');
    expect(screen.queryByRole('list', { name: 'Productos' })).not.toBeInTheDocument();
  });

  it('renders a card per product with its nested category, price and stock', async () => {
    productService.list.mockResolvedValue(
      pageOf([
        product(1, 'Audífonos Bluetooth', { price: '1399.90' }),
        product(2, 'Micrófono USB', { stock: 0, image: null }),
      ]),
    );
    renderPage();

    const grid = await screen.findByRole('list', { name: 'Productos' });
    expect(screen.queryByText('Cargando productos…')).not.toBeInTheDocument();
    expect(within(grid).getAllByRole('article')).toHaveLength(2);

    const first = within(grid).getByRole('article', { name: 'Audífonos Bluetooth' });
    expect(within(first).getByRole('img', { name: 'Audífonos Bluetooth' })).toHaveAttribute(
      'src',
      'http://127.0.0.1:8000/media/products/1.png',
    );
    expect(within(first).getByText('Audio')).toBeInTheDocument();
    expect(within(first).getByText(/S\/\s1,399\.90/)).toBeInTheDocument();
    expect(within(first).getByText('12 unidades disponibles')).toBeInTheDocument();

    const second = within(grid).getByRole('article', { name: 'Micrófono USB' });
    expect(within(second).getByText('Agotado')).toBeInTheDocument();
  });

  it('asks the service for the page in the URL and cancels on unmount', () => {
    productService.list.mockReturnValue(pending());
    const { unmount } = renderPage('/catalogo?page=2');

    expect(productService.list).toHaveBeenCalledWith(expect.objectContaining({ page: 2, category: '' }));
    const { signal } = lastProductQuery();
    expect(signal.aborted).toBe(false);

    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('moves to the next page with the pagination', async () => {
    productService.list.mockResolvedValueOnce(
      pageOf([product(1, 'Parlante')], { count: 13, next: 'http://api/?page=2' }),
    );
    productService.list.mockResolvedValueOnce(
      pageOf([product(13, 'Micrófono USB')], { count: 13, previous: 'http://api/' }),
    );
    renderPage();

    await screen.findByText('Parlante');
    expect(screen.getByText(/13 producto\(s\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Siguiente/ }));

    expect(await screen.findByText('Micrófono USB')).toBeInTheDocument();
    expect(lastProductQuery()).toMatchObject({ page: 2 });
    expect(currentUrl()).toBe('/catalogo?page=2');
  });

  it('explains the error and retries the request', async () => {
    productService.list.mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' });
    productService.list.mockResolvedValueOnce(pageOf([product(5, 'Parlante Portátil')]));
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se pudo conectar con la API');
    expect(alert).toHaveTextContent('network');

    await userEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Parlante Portátil')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(productService.list).toHaveBeenCalledTimes(2);
  });

  it('shows the HTTP status of a server error', async () => {
    productService.list.mockRejectedValue({ response: { status: 500, data: {} } });
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Error interno del servidor');
    expect(alert).toHaveTextContent('HTTP 500');
  });

  it('shows the empty state when there are no products', async () => {
    productService.list.mockResolvedValue(pageOf([]));
    renderPage();

    expect(await screen.findByText('Todavía no hay productos en el catálogo')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Productos' })).not.toBeInTheDocument();
  });

  it('reloads with the refresh button', async () => {
    productService.list.mockResolvedValueOnce(pageOf([product(1, 'Parlante')]));
    productService.list.mockResolvedValueOnce(pageOf([product(1, 'Parlante'), product(2, 'Micrófono USB')]));
    renderPage();

    await screen.findByText('Parlante');
    await userEvent.click(screen.getByRole('button', { name: /Actualizar/ }));

    expect(await screen.findByText('Micrófono USB')).toBeInTheDocument();
  });
});

describe('CatalogPage category filter', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    categoryService.listAll.mockResolvedValue(CATEGORIES);
    productService.list.mockResolvedValue(pageOf([product(1, 'Parlante')]));
  });

  it('lists "Todas" and every category from the API with its product count', async () => {
    renderPage();

    await screen.findByRole('navigation', { name: 'Filtrar por categoría' });
    const buttons = within(filter()).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Todas6', 'Audio2', 'Cámaras4', 'Drones0']);
    expect(filterButton('Todas')).toHaveAttribute('aria-pressed', 'true');
    expect(filterButton('Cámaras')).toHaveAccessibleName('Cámaras, 4 productos');
    expect(filterButton('Drones')).toHaveAccessibleName('Drones, 0 productos');
    expect(categoryService.listAll).toHaveBeenCalledTimes(1);
  });

  it('shows a loading text until the categories arrive', () => {
    categoryService.listAll.mockReturnValue(pending());
    renderPage();

    expect(screen.getByText('Cargando categorías…')).toBeInTheDocument();
  });

  it('asks the server for the chosen category and stores its slug in the URL', async () => {
    renderPage();
    await screen.findByText('Parlante');
    productService.list.mockResolvedValueOnce(pageOf([product(20, 'Cámara Deportiva', { category: cameras })]));

    await userEvent.click(filterButton('Cámaras'));

    expect(await screen.findByText('Cámara Deportiva')).toBeInTheDocument();
    expect(lastProductQuery()).toMatchObject({ category: 7, page: 1 });
    expect(currentUrl()).toBe('/catalogo?categoria=camaras');
    expect(filterButton('Cámaras')).toHaveAttribute('aria-pressed', 'true');
    expect(filterButton('Todas')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Fotos y video.')).toBeInTheDocument();
  });

  it('opens a shared link filtered without requesting all products first', async () => {
    renderPage('/catalogo?categoria=audio');

    expect(await screen.findByText('Parlante')).toBeInTheDocument();
    expect(productService.list).toHaveBeenCalledTimes(1);
    expect(lastProductQuery()).toMatchObject({ category: 3, page: 1 });
    expect(filterButton('Audio')).toHaveAttribute('aria-pressed', 'true');
  });

  it('goes back to every product with "Todas"', async () => {
    renderPage('/catalogo?categoria=audio');
    await screen.findByText('Parlante');

    await userEvent.click(filterButton('Todas'));

    expect(currentUrl()).toBe('/catalogo');
    expect(lastProductQuery()).toMatchObject({ category: '', page: 1 });
  });

  it('starts on page 1 when the category changes', async () => {
    renderPage('/catalogo?page=3');
    await screen.findByText('Parlante');

    await userEvent.click(filterButton('Audio'));

    expect(currentUrl()).toBe('/catalogo?categoria=audio');
    expect(lastProductQuery()).toMatchObject({ category: 3, page: 1 });
  });

  it('keeps the category when paginating', async () => {
    productService.list.mockResolvedValue(
      pageOf([product(1, 'Parlante')], { count: 30, next: 'http://api/?page=2' }),
    );
    renderPage('/catalogo?categoria=camaras');
    await screen.findByText('Parlante');

    await userEvent.click(screen.getByRole('button', { name: /Siguiente/ }));

    expect(currentUrl()).toBe('/catalogo?categoria=camaras&page=2');
    expect(lastProductQuery()).toMatchObject({ category: 7, page: 2 });
  });

  it('shows the empty state of a category without products', async () => {
    productService.list.mockResolvedValue(pageOf([]));
    renderPage('/catalogo?categoria=drones');

    expect(await screen.findByText('No hay productos en Drones')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver todos los productos' }));
    expect(currentUrl()).toBe('/catalogo');
  });

  it('explains an unknown category slug and does not request products', async () => {
    renderPage('/catalogo?categoria=no-existe');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No existe la categoría “no-existe”');
    expect(productService.list).not.toHaveBeenCalled();

    await userEvent.click(within(alert).getByRole('button', { name: 'Ver todos los productos' }));

    expect(await screen.findByText('Parlante')).toBeInTheDocument();
    expect(lastProductQuery()).toMatchObject({ category: '' });
  });

  it('still shows the products when the categories fail, and retries them', async () => {
    categoryService.listAll.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    renderPage();

    expect(await screen.findByText('Parlante')).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('No se pudieron cargar las categorías');

    await userEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('navigation', { name: 'Filtrar por categoría' })).toBeInTheDocument();
    expect(categoryService.listAll).toHaveBeenCalledTimes(2);
  });

  it('shows a single error when products and categories both fail, and retries both', async () => {
    categoryService.listAll.mockRejectedValueOnce({ code: 'ERR_NETWORK' });
    productService.list.mockRejectedValueOnce({ code: 'ERR_NETWORK' });
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se pudo conectar con la API');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByRole('navigation', { name: 'Filtrar por categoría' })).not.toBeInTheDocument();

    await userEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Parlante')).toBeInTheDocument();
    expect(await screen.findByRole('navigation', { name: 'Filtrar por categoría' })).toBeInTheDocument();
    expect(categoryService.listAll).toHaveBeenCalledTimes(2);
    expect(productService.list).toHaveBeenCalledTimes(2);
  });

  it('shows the category error when a shared link cannot be resolved', async () => {
    categoryService.listAll.mockRejectedValueOnce({ code: 'ERR_NETWORK' });
    renderPage('/catalogo?categoria=audio');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se pudo conectar con la API');
    expect(productService.list).not.toHaveBeenCalled();

    await userEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Parlante')).toBeInTheDocument();
    expect(lastProductQuery()).toMatchObject({ category: 3 });
  });
});

describe('CatalogPage after creating a product', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    categoryService.listAll.mockResolvedValue(CATEGORIES);
    productService.list.mockResolvedValue(pageOf([product(31, 'Cámara Deportiva')]));
  });

  it('links to the new product form', async () => {
    renderPage();
    expect(screen.getByRole('link', { name: '+ Nuevo producto' })).toHaveAttribute('href', '/catalogo/nuevo');
  });

  it('shows the notice sent by the form once and lets the user close it', async () => {
    render(
      <FakeAuthProvider user={PROFE}>
        <CartProvider>
          <MemoryRouter
            initialEntries={[{ pathname: '/catalogo', state: { notice: { type: 'success', text: 'Se creó el producto “Cámara Deportiva” (#31).' } } }]}
          >
            <CatalogPage />
          </MemoryRouter>
        </CartProvider>
      </FakeAuthProvider>,
    );

    expect(screen.getByText('Se creó el producto “Cámara Deportiva” (#31).')).toBeInTheDocument();
    expect(await screen.findByText('Cámara Deportiva')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByText(/Se creó el producto/)).not.toBeInTheDocument();
  });
});

describe('CatalogPage edit and delete', () => {
  const speaker = product(1, 'Parlante Portátil');
  const mic = product(2, 'Micrófono USB');

  beforeEach(() => {
    vi.resetAllMocks();
    categoryService.listAll.mockResolvedValue(CATEGORIES);
    productService.list.mockResolvedValue(pageOf([speaker, mic]));
  });

  const card = (name) => screen.getByRole('article', { name });
  const askDelete = (user, name) => user.click(within(card(name)).getByRole('button', { name: `Eliminar ${name}` }));
  const confirmDelete = (user, name) =>
    user.click(screen.getByRole('button', { name: `Confirmar eliminación de ${name}` }));

  it.each([
    ['an anonymous visitor', null],
    ['a buyer', BUYER],
  ])('hides Nuevo producto, Editar and Eliminar from %s', async (_label, user) => {
    renderPage('/catalogo', user);
    await screen.findByText('Parlante Portátil');

    expect(screen.queryByRole('link', { name: '+ Nuevo producto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Editar / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Eliminar / })).not.toBeInTheDocument();
  });

  it('shows every catalog action to staff without the profe group', async () => {
    renderPage('/catalogo', STAFF);
    await screen.findByText('Parlante Portátil');

    expect(screen.getByRole('link', { name: '+ Nuevo producto' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^Editar / })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /^Eliminar / })).toHaveLength(2);
  });

  it('gives every card an edit link and a delete button', async () => {
    renderPage();
    await screen.findByText('Parlante Portátil');

    const speakerCard = card('Parlante Portátil');
    expect(within(speakerCard).getByRole('link', { name: 'Editar Parlante Portátil' })).toHaveAttribute(
      'href',
      '/catalogo/1/editar',
    );
    expect(within(speakerCard).getByRole('button', { name: 'Eliminar Parlante Portátil' })).toBeInTheDocument();
  });

  it('asks for confirmation inside the card before deleting', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Parlante Portátil');

    await askDelete(user, 'Parlante Portátil');

    expect(productService.remove).not.toHaveBeenCalled();
    expect(
      within(card('Parlante Portátil')).getByRole('button', { name: 'Confirmar eliminación de Parlante Portátil' }),
    ).toHaveTextContent('¿Eliminar?');

    await user.click(within(card('Parlante Portátil')).getByRole('button', { name: 'Cancelar' }));
    expect(within(card('Parlante Portátil')).getByRole('button', { name: 'Eliminar Parlante Portátil' })).toBeInTheDocument();
    expect(productService.remove).not.toHaveBeenCalled();
  });

  it('removes the card after a confirmed delete without reloading the list', async () => {
    const user = userEvent.setup();
    let finishDelete;
    productService.remove.mockReturnValue(
      new Promise((resolve) => {
        finishDelete = resolve;
      }),
    );
    renderPage();
    await screen.findByText('Parlante Portátil');
    expect(screen.getByText(/2 producto\(s\)/)).toBeInTheDocument();

    await askDelete(user, 'Parlante Portátil');
    await confirmDelete(user, 'Parlante Portátil');

    expect(productService.remove).toHaveBeenCalledWith(1);
    expect(within(card('Parlante Portátil')).getByRole('button', { name: 'Eliminando…' })).toBeDisabled();

    finishDelete();

    await waitFor(() => expect(screen.queryByRole('article', { name: 'Parlante Portátil' })).not.toBeInTheDocument());
    expect(card('Micrófono USB')).toBeInTheDocument();
    expect(screen.getByText('Se eliminó el producto “Parlante Portátil”.')).toBeInTheDocument();
    expect(screen.getByText(/1 producto\(s\)/)).toBeInTheDocument();
    expect(productService.list).toHaveBeenCalledTimes(1);
    // The filter counts are refreshed.
    expect(categoryService.listAll).toHaveBeenCalledTimes(2);
  });

  it('keeps the card and explains the error when the delete fails', async () => {
    const user = userEvent.setup();
    productService.remove.mockRejectedValueOnce({
      response: { status: 403, data: { detail: 'Usted no tiene permiso para realizar esta acción.' } },
    });
    productService.remove.mockResolvedValueOnce(undefined);
    renderPage();
    await screen.findByText('Parlante Portátil');

    await askDelete(user, 'Parlante Portátil');
    await confirmDelete(user, 'Parlante Portátil');

    const alert = await within(card('Parlante Portátil')).findByRole('alert');
    expect(alert).toHaveTextContent('No se pudo eliminar.');
    expect(alert).toHaveTextContent('No tienes permiso para esta operación');
    expect(alert).toHaveTextContent('Usted no tiene permiso para realizar esta acción.');
    expect(within(card('Micrófono USB')).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/2 producto\(s\)/)).toBeInTheDocument();

    // A second attempt clears the error and removes the card.
    await askDelete(user, 'Parlante Portátil');
    await confirmDelete(user, 'Parlante Portátil');
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Parlante Portátil' })).not.toBeInTheDocument());
  });

  it('explains a network error while deleting', async () => {
    const user = userEvent.setup();
    productService.remove.mockRejectedValue({ code: 'ERR_NETWORK' });
    renderPage();
    await screen.findByText('Micrófono USB');

    await askDelete(user, 'Micrófono USB');
    await confirmDelete(user, 'Micrófono USB');

    expect(await within(card('Micrófono USB')).findByRole('alert')).toHaveTextContent('No se pudo conectar con la API');
  });

  it('goes back one page when the last card of a page is deleted', async () => {
    const user = userEvent.setup();
    productService.list.mockResolvedValue(pageOf([speaker], { count: 13, previous: 'http://api/' }));
    productService.remove.mockResolvedValue(undefined);
    renderPage('/catalogo?categoria=audio&page=2');
    await screen.findByText('Parlante Portátil');

    await askDelete(user, 'Parlante Portátil');
    await confirmDelete(user, 'Parlante Portátil');

    await waitFor(() => expect(currentUrl()).toBe('/catalogo?categoria=audio'));
    expect(lastProductQuery()).toMatchObject({ page: 1, category: 3 });
  });

  it('brings the next products when page 1 becomes empty', async () => {
    const user = userEvent.setup();
    productService.list.mockResolvedValueOnce(pageOf([speaker], { count: 2, next: 'http://api/?page=2' }));
    productService.list.mockResolvedValueOnce(pageOf([mic]));
    productService.remove.mockResolvedValue(undefined);
    renderPage();
    await screen.findByText('Parlante Portátil');

    await askDelete(user, 'Parlante Portátil');
    await confirmDelete(user, 'Parlante Portátil');

    expect(await screen.findByText('Micrófono USB')).toBeInTheDocument();
    expect(productService.list).toHaveBeenCalledTimes(2);
  });

  it('shows the empty state after deleting the only product', async () => {
    const user = userEvent.setup();
    productService.list.mockResolvedValue(pageOf([speaker]));
    productService.remove.mockResolvedValue(undefined);
    renderPage();
    await screen.findByText('Parlante Portátil');

    await askDelete(user, 'Parlante Portátil');
    await confirmDelete(user, 'Parlante Portátil');

    expect(await screen.findByText('Todavía no hay productos en el catálogo')).toBeInTheDocument();
  });
});

describe('Catalog route', () => {
  // The whole App uses the real AuthProvider: a stored profe session, and
  // the startup /me check answered with the same user.
  afterEach(() => clearSession());

  beforeEach(() => {
    vi.resetAllMocks();
    saveSession({ token: 'token-de-prueba', user: PROFE });
    authService.me.mockResolvedValue(PROFE);
    categoryService.listAll.mockResolvedValue(CATEGORIES);
  });

  it('is reachable from the "Catálogo" link in the header', async () => {
    productService.list.mockResolvedValue(pageOf([product(1, 'Parlante')]));
    render(
      <MemoryRouter initialEntries={['/catalogo']}>
        <App />
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: 'Catálogo' });
    expect(link).toHaveAttribute('href', '/catalogo');
    expect(link).toHaveClass('active');
    expect(screen.getByRole('heading', { level: 1, name: 'Catálogo' })).toBeInTheDocument();
    expect(await screen.findByText('Parlante')).toBeInTheDocument();
  });

  it('opens the product form at /catalogo/nuevo', async () => {
    render(
      <MemoryRouter initialEntries={['/catalogo/nuevo']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Nuevo producto' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Audio' })).toBeInTheDocument();
  });

  it('opens the edit form at /catalogo/:id/editar', async () => {
    productService.get.mockResolvedValue(product(1, 'Parlante Portátil'));
    render(
      <MemoryRouter initialEntries={['/catalogo/1/editar']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Editar producto' })).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Parlante Portátil')).toBeInTheDocument();
    expect(productService.get).toHaveBeenCalledWith('1', expect.anything());
  });
});
