import { Link, useParams } from 'react-router-dom';
import ErrorMessage from '../../components/ErrorMessage/ErrorMessage.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useProduct } from '../../hooks/useProduct.js';
import { formatPrice } from '../../utils/currency.js';
import { stockStatus } from '../../utils/stock.js';
import './ProductDetailPage.css';

/**
 * /catalogo/:id: image, category, description, price, stock and the
 * "Agregar al carrito" button (limited to the available stock).
 */
function ProductDetailPage() {
  const { id } = useParams();
  const { product, isLoading, error, reload } = useProduct(id);
  const { canManageCatalog } = useAuth();
  const { add, quantityOf } = useCart();

  return (
    <section className="product-detail">
      <p className="product-detail__back">
        <Link to="/catalogo">← Volver al catálogo</Link>
      </p>

      {error && <ErrorMessage error={error} onRetry={reload} />}
      {isLoading && (
        <div className="product-detail__card card product-detail__loading" role="status" aria-busy="true">
          Cargando producto…
        </div>
      )}
      {product && <ProductDetail product={product} onAddToCart={add} inCart={quantityOf(product.id)} canEdit={canManageCatalog} />}
    </section>
  );
}

function ProductDetail({ product, onAddToCart, inCart, canEdit }) {
  const { id, name, description, price, stock, image, category } = product;
  const status = stockStatus(stock);
  const isSoldOut = stock <= 0;
  const atLimit = !isSoldOut && inCart >= stock;

  return (
    <article className="product-detail__card card" aria-labelledby="product-detail-name">
      <div className="product-detail__media">
        {image ? (
          <img src={image} alt={name} width="600" height="400" />
        ) : (
          <div className="product-detail__placeholder" role="img" aria-label={`${name} (sin imagen)`}>
            {name.charAt(0)}
          </div>
        )}
      </div>

      <div className="product-detail__body">
        {category && (
          <Link className="product-detail__category" to={`/catalogo?categoria=${encodeURIComponent(category.slug)}`}>
            {category.name}
          </Link>
        )}
        <h1 id="product-detail-name">{name}</h1>
        <p className="product-detail__price">{formatPrice(price)}</p>
        <p className={`product-detail__stock product-detail__stock--${status.level}`}>{status.text}</p>
        {inCart > 0 && (
          <p className="product-detail__in-cart" role="status">
            {atLimit
              ? `Tienes en el carrito las ${inCart} unidades disponibles.`
              : `En el carrito: ${inCart} ${inCart === 1 ? 'unidad' : 'unidades'}.`}
          </p>
        )}
        <p className="product-detail__description">{description || 'Este producto no tiene descripción.'}</p>

        <div className="product-detail__actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onAddToCart(product)}
            disabled={isSoldOut || atLimit}
          >
            Agregar al carrito
          </button>
          <Link className="btn btn-secondary" to="/carrito">
            Ver carrito
          </Link>
          {canEdit && (
            <Link className="btn btn-secondary" to={`/catalogo/${id}/editar`}>
              Editar
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

export default ProductDetailPage;
