import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../../context/CartContext.jsx';
import { lineSubtotal } from '../../context/cartReducer.js';
import { formatPrice } from '../../utils/currency.js';
import './CartPage.css';

/**
 * /carrito: one line per product with image, name, unit price, editable
 * quantity (1..stock), subtotal and "Quitar", plus the provisional total.
 */
function CartPage() {
  const { items, units, total, setQuantity, remove, clear } = useCart();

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
          <CartLine key={item.productId} item={item} onQuantity={setQuantity} onRemove={remove} />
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
        <Link className="btn btn-secondary" to="/catalogo">
          Seguir comprando
        </Link>
      </aside>
    </section>
  );
}

function CartLine({ item, onQuantity, onRemove }) {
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
      </div>

      <div className="cart-line__quantity">
        <label htmlFor={inputId}>Cantidad</label>
        <div className="cart-line__stepper">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onQuantity(productId, quantity - 1)}
            disabled={quantity <= 1}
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
            aria-describedby={`${inputId}-hint`}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onQuantity(productId, quantity + 1)}
            disabled={quantity >= stock}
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
        aria-label={`Quitar ${name} del carrito`}
      >
        Quitar
      </button>
    </li>
  );
}

export default CartPage;
