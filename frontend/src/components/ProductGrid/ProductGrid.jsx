import ProductCard from '../ProductCard/ProductCard.jsx';
import './ProductGrid.css';

/**
 * Responsive grid of product cards. Dims while a refresh is in flight.
 * With onDelete each card gets Editar / Eliminar; deleteErrors maps id -> error.
 * With onAddToCart each card gets "Agregar al carrito"; cartQuantityOf(id) gives its units in the cart.
 */
function ProductGrid({
  products,
  isRefreshing = false,
  onDelete,
  deletingId = null,
  deleteErrors = {},
  onAddToCart,
  cartQuantityOf,
}) {
  return (
    <ul
      className={`product-grid${isRefreshing ? ' product-grid--refreshing' : ''}`}
      aria-label="Productos"
      aria-busy={isRefreshing}
    >
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard
            product={product}
            editPath={onDelete ? `/catalogo/${product.id}/editar` : undefined}
            onDelete={onDelete}
            isDeleting={deletingId === product.id}
            deleteError={deleteErrors[product.id] ?? null}
            onAddToCart={onAddToCart}
            cartQuantity={cartQuantityOf ? cartQuantityOf(product.id) : 0}
          />
        </li>
      ))}
    </ul>
  );
}

export default ProductGrid;
