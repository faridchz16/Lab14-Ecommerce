import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

/**
 * Guards a screen (children) or a group of routes (<Outlet />).
 * - No session: redirects to /ingresar?next=<current page>.
 * - requireManager and the user is not profe/staff: explains it, without
 *   sending a logged-in user back to the login form.
 * The API applies the same rules; this only avoids screens that would fail.
 */
function ProtectedRoute({ requireManager = false, children }) {
  const { isAuthenticated, canManageCatalog } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/ingresar?next=${encodeURIComponent(next)}`} replace />;
  }

  if (requireManager && !canManageCatalog) {
    return (
      <section className="card" role="alert" style={{ padding: 32, textAlign: 'center' }}>
        <h1>No tienes permiso para esta pantalla</h1>
        <p>Solo el personal de la tienda (profe o staff) puede crear o editar productos.</p>
        <Link className="btn btn-primary" to="/catalogo">
          Volver al catálogo
        </Link>
      </section>
    );
  }

  return children ?? <Outlet />;
}

export default ProtectedRoute;
