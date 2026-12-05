import { Link } from 'react-router-dom';

/** /carrito: the cart contents are added in the cart step. */
function CartPage() {
  return (
    <section className="card" style={{ padding: 32, textAlign: 'center' }}>
      <h1>Carrito</h1>
      <p>Tu carrito está vacío.</p>
      <Link className="btn btn-primary" to="/catalogo">
        Ver el catálogo
      </Link>
    </section>
  );
}

export default CartPage;
