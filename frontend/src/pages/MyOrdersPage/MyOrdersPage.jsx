import { displayName, useAuth } from '../../context/AuthContext.jsx';

/** /mis-pedidos (protected): the order list is added in the orders step. */
function MyOrdersPage() {
  const { user } = useAuth();
  return (
    <section className="card" style={{ padding: 32 }}>
      <h1>Mis pedidos</h1>
      <p>Pedidos de {displayName(user)}. Todavía no tienes pedidos.</p>
    </section>
  );
}

export default MyOrdersPage;
