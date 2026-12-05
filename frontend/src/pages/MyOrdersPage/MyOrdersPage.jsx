import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import ErrorMessage from '../../components/ErrorMessage/ErrorMessage.jsx';
import Pagination from '../../components/Pagination/Pagination.jsx';
import { useOrders } from '../../hooks/useOrders.js';
import { formatPrice } from '../../utils/currency.js';
import { formatDateTime } from '../../utils/date.js';
import './MyOrdersPage.css';

// Must match OrderPagination.page_size in backend/orders/views.py.
const PAGE_SIZE = 10;

/**
 * /mis-pedidos (protected): orders of the logged-in user with date, status,
 * lines and total, and the loading / error / data states of the request.
 * After "Confirmar pedido" the cart sends { createdOrder: { id, total } }.
 */
function MyOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const { data, isLoading, error, reload } = useOrders({ page });

  const location = useLocation();
  const navigate = useNavigate();
  const [created] = useState(location.state?.createdOrder ?? null);
  const [showNotice, setShowNotice] = useState(Boolean(created));

  // Consume the router state once so a reload does not repeat the notice.
  useEffect(() => {
    if (location.state?.createdOrder) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }
  }, [location, navigate]);

  const goToPage = (nextPage) => {
    setSearchParams(nextPage > 1 ? { page: String(nextPage) } : {});
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  return (
    <section className="orders-page">
      <header className="orders-page__header">
        <h1>Mis pedidos</h1>
        <button type="button" className="btn btn-secondary" onClick={reload} disabled={isLoading}>
          ↻ Actualizar
        </button>
      </header>

      {created && showNotice && (
        <div className="orders-page__flash" role="status">
          <span>
            Pedido <strong>#{created.id}</strong> creado. Total confirmado por el servidor:{' '}
            <strong>{formatPrice(created.total)}</strong>.
          </span>
          <button type="button" onClick={() => setShowNotice(false)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}

      {renderContent()}
    </section>
  );

  function renderContent() {
    if (error) {
      return <ErrorMessage error={error} onRetry={reload} />;
    }
    if (isLoading && !data) {
      return (
        <div className="orders-page__loading card" role="status" aria-busy="true">
          Cargando pedidos…
        </div>
      );
    }
    if (data.results.length === 0) {
      return (
        <div className="orders-page__empty card">
          <h2>Todavía no tienes pedidos</h2>
          <p>Cuando confirmes un carrito, tus pedidos aparecerán aquí.</p>
          <Link className="btn btn-primary" to="/catalogo">
            Ir al catálogo
          </Link>
        </div>
      );
    }
    return (
      <>
        <ul className={`orders-page__list${isLoading ? ' orders-page__list--refreshing' : ''}`} aria-label="Pedidos">
          {data.results.map((order) => (
            <li key={order.id}>
              <OrderCard order={order} />
            </li>
          ))}
        </ul>
        <Pagination
          page={page}
          count={data.count}
          pageSize={PAGE_SIZE}
          hasPrevious={Boolean(data.previous)}
          hasNext={Boolean(data.next)}
          onChange={goToPage}
          disabled={isLoading}
          itemLabel="pedido(s)"
        />
      </>
    );
  }
}

function OrderCard({ order }) {
  const titleId = `order-${order.id}-title`;
  return (
    <article className="order-card card" aria-labelledby={titleId}>
      <header className="order-card__header">
        <div>
          <h2 id={titleId}>Pedido #{order.id}</h2>
          <time dateTime={order.created_at}>{formatDateTime(order.created_at)}</time>
        </div>
        <span className={`order-card__status order-card__status--${order.status}`}>
          {order.status_display ?? order.status}
        </span>
      </header>

      <table className="order-card__lines">
        <caption className="visually-hidden">Productos del pedido #{order.id}</caption>
        <thead>
          <tr>
            <th scope="col">Producto</th>
            <th scope="col">Cantidad</th>
            <th scope="col">Precio unitario</th>
            <th scope="col">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link to={`/catalogo/${item.product.id}`}>{item.product.name}</Link>
              </td>
              <td>{item.quantity}</td>
              <td>{formatPrice(item.unit_price)}</td>
              <td>{formatPrice(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>
              Total
            </th>
            <td data-testid={`order-total-${order.id}`}>{formatPrice(order.total)}</td>
          </tr>
        </tfoot>
      </table>
    </article>
  );
}

export default MyOrdersPage;
