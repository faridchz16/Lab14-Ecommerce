import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { lineSubtotal } from '../../context/cartReducer.js';
import { ERROR_KIND, parseApiError } from '../../services/errors.js';
import { orderService } from '../../services/orderService.js';
import { formatPrice } from '../../utils/currency.js';
import './CartPage.css';

const LOGIN_FOR_CART = `/ingresar?next=${encodeURIComponent('/carrito')}`;

/**
 * /carrito: one line per product with image, name, unit price, editable
 * quantity (1..stock), subtotal and "Quitar", plus the provisional total.
 * "Confirmar pedido" sends only product ids and quantities: the server
 * computes prices, total and stock, and answers 409 if stock is missing.
 */
function CartPage() {
  const { items, units, total, setQuantity, remove, clear } = useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The error belongs to the cart contents it was produced for: once the
  // user edits the cart it no longer applies and disappears.
  const [failure, setFailure] = useState({ items: null, error: null });
  const orderError = failure.items === items ? failure.error : null;
  const problems = Object.fromEntries((orderError?.items ?? []).map((item) => [item.product_id, item.message]));

  const handleConfirm = async () => {
    if (!isAuthenticated) {
      navigate(LOGIN_FOR_CART);
      return;
    }
    setIsSubmitting(true);
    setFailure({ items: null, error: null });
    try {
      const order = await orderService.create(items);
      clear();
      navigate('/mis-pedidos', { state: { createdOrder: { id: order.id, total: order.total } } });
    } catch (err) {
      const parsed = parseApiError(err);
      if (parsed) {
        setFailure({ items, error: parsed });
      }
      setIsSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <section className="cart-page">
        <h1>Carrito</h1>
        <div className="cart-page__empty card">
          <h2>Tu carrito está vacío</h2>
          <p>Agrega productos desde el catálogo para verlos aquí.</p>
          <Link className="btn btn-primary" to="/catalogo">
            Ver el catálogo
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="cart-page">
      <header className="cart-page__header">
        <h1>Carrito</h1>
        <button type="button" className="btn btn-danger btn-sm" onClick={clear}>
          Vaciar carrito
        </button>
      </header>

      <ul className="cart-page__lines" aria-label="Productos en el carrito">
        {items.map((item) => (
          <CartLine
            key={item.productId}
            item={item}
            onQuantity={setQuantity}
            onRemove={remove}
            problem={problems[item.productId] ?? null}
            disabled={isSubmitting}
          />
        ))}
      </ul>

      <aside className="cart-page__summary card" aria-labelledby="cart-summary-title">
        <h2 id="cart-summary-title">Resumen</h2>
        <dl>
          <div>
            <dt>Unidades</dt>
            <dd>{units}</dd>
          </div>
          <div className="cart-page__total">
            <dt>Total provisional</dt>
            <dd data-testid="cart-total">{formatPrice(total)}</dd>
          </div>
        </dl>
        <p className="cart-page__notice" role="note">
          <strong>Este total es PROVISIONAL.</strong> Se calcula con los precios que viste en el catálogo; el
          servidor vuelve a comprobar precios y existencias y confirma el total definitivo al crear el pedido.
        </p>

        {orderError && <OrderErrorAlert error={orderError} />}

        <button type="button" className="btn btn-primary" onClick={handleConfirm} disabled={isSubmitting}>
          {isSubmitting ? 'Enviando pedido…' : 'Confirmar pedido'}
        </button>
        {!isAuthenticated && <p className="cart-page__hint">Te pediremos ingresar con tu cuenta antes de confirmar.</p>}
        <Link className="btn btn-secondary" to="/catalogo">
          Seguir comprando
        </Link>
      </aside>
    </section>
  );
}

/** Why the order was not created. The cart is kept so the user can fix it. */
function OrderErrorAlert({ error }) {
  let message = error.message;
  if (error.kind === ERROR_KIND.VALIDATION) {
    // e.g. a product deleted from the catalog: "El producto 9 no existe."
    message = Object.values(error.fieldErrors).join(' ') || message;
  }
  if (error.kind === ERROR_KIND.AUTH && error.status === 401) {
    message = 'Tu sesión terminó. Vuelve a ingresar para confirmar el pedido; tu carrito se conserva.';
  }
  return (
    <div className="cart-page__error" role="alert">
      <strong>No se creó el pedido.</strong> {message}
      {error.items?.length > 0 && (
        <ul>
          {error.items.map((item) => (
            <li key={item.product_id}>{item.message}</li>
          ))}
        </ul>
      )}
      {error.kind === ERROR_KIND.AUTH && error.status === 401 && <Link to={LOGIN_FOR_CART}>Ingresar</Link>}
    </div>
  );
}

function CartLine({ item, onQuantity, onRemove, problem = null, disabled = false }) {
  const { productId, name, price, image, stock, quantity } = item;
  // Text being typed in the quantity field; null shows the cart quantity.
  const [draft, setDraft] = useState(null);
  const inputId = `cart-qty-${productId}`;

  const handleChange = (event) => {
    const { value } = event.target;
    const number = Number.parseInt(value, 10);
    if (Number.isInteger(number) && number >= 1) {
      // The reducer limits it to the stock; the field shows the result.
      onQuantity(productId, number);
      setDraft(null);
    } else {
      // Empty while typing: keep it until a valid number or blur.
      setDraft(value);
    }
  };

  return (
    <li className="cart-line card">
      <Link className="cart-line__media" to={`/catalogo/${productId}`} tabIndex={-1} aria-hidden="true">
        {image ? <img src={image} alt="" width="96" height="64" /> : <span>{name.charAt(0)}</span>}
      </Link>

      <div className="cart-line__info">
        <h2 className="cart-line__name">
          <Link to={`/catalogo/${productId}`}>{name}</Link>
        </h2>
        <p className="cart-line__unit">
          Precio unitario: <span>{formatPrice(price)}</span>
        </p>
        {problem && <p className="cart-line__problem">{problem}</p>}
      </div>

      <div className="cart-line__quantity">
        <label htmlFor={inputId}>Cantidad</label>
        <div className="cart-line__stepper">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onQuantity(productId, quantity - 1)}
            disabled={disabled || quantity <= 1}
            aria-label={`Quitar una unidad de ${name}`}
          >
            −
          </button>
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min="1"
            max={stock}
            step="1"
            value={draft ?? String(quantity)}
            onChange={handleChange}
            onBlur={() => setDraft(null)}
            disabled={disabled}
            aria-invalid={Boolean(problem) || undefined}
            aria-describedby={`${inputId}-hint`}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onQuantity(productId, quantity + 1)}
            disabled={disabled || quantity >= stock}
            aria-label={`Agregar una unidad de ${name}`}
          >
            +
          </button>
        </div>
        <small id={`${inputId}-hint`}>Máximo {stock}</small>
      </div>

      <p className="cart-line__subtotal">
        <span>Subtotal</span>
        <strong data-testid={`subtotal-${productId}`}>{formatPrice(lineSubtotal(item))}</strong>
      </p>

      <button
        type="button"
        className="btn btn-danger btn-sm cart-line__remove"
        onClick={() => onRemove(productId)}
        disabled={disabled}
        aria-label={`Quitar ${name} del carrito`}
      >
        Quitar
      </button>
    </li>
  );
}

export default CartPage;
