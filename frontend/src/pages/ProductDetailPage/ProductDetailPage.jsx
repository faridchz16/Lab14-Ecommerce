import { Link, useParams } from 'react-router-dom';
import ErrorMessage from '../../components/ErrorMessage/ErrorMessage.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useProduct } from '../../hooks/useProduct.js';
import { formatPrice } from '../../utils/currency.js';
import { stockStatus } from '../../utils/stock.js';
import './ProductDetailPage.css';

/**
 * /catalogo/:id: image, category, description, price, stock and the
 * "Agregar al carrito" button. onAddToCart is connected in the cart step.
 */
function ProductDetailPage({ onAddToCart }) {
  const { id } = useParams();
  const { product, isLoading, error, reload } = useProduct(id);
  const { canManageCatalog } = useAuth();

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
      {product && <ProductDetail product={product} onAddToCart={onAddToCart} canEdit={canManageCatalog} />}
    </section>
  );
}

function ProductDetail({ product, onAddToCart, canEdit }) {
  const { id, name, description, price, stock, image, category } = product;
  const status = stockStatus(stock);
  const isSoldOut = stock <= 0;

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
        <p className="product-detail__description">{description || 'Este producto no tiene descripción.'}</p>

        <div className="product-detail__actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onAddToCart?.(product)}
            disabled={isSoldOut || !onAddToCart}
          >
            Agregar al carrito
          </button>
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
