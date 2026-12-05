import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { displayName, useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { API_BASE_URL } from '../../services/config.js';
import './Layout.css';

/** Session area of the header: greeting and Salir, or the Ingresar link. */
function SessionMenu() {
  const { user, isAuthenticated, logout } = useAuth();
  const { clear: clearCart } = useCart();
  const location = useLocation();
  const [isLeaving, setIsLeaving] = useState(false);

  if (!isAuthenticated) {
    // Come back to the current page after logging in.
    const here = `${location.pathname}${location.search}`;
    const to = location.pathname === '/ingresar' ? '/ingresar' : `/ingresar?next=${encodeURIComponent(here)}`;
    return (
      <Link className="btn btn-primary btn-sm" to={to}>
        Ingresar
      </Link>
    );
  }

  const handleLogout = async () => {
    setIsLeaving(true);
    try {
      await logout();
    } finally {
      // The next person using this browser must not see this user's cart.
      clearCart();
      setIsLeaving(false);
    }
  };

  return (
    <div className="layout__session">
      <span className="layout__greeting">Hola, {displayName(user)}</span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout} disabled={isLeaving}>
        Salir
      </button>
    </div>
  );
}

/** Carrito link with the number of units in the cart. */
function CartLink() {
  const { units } = useCart();
  const label = units === 1 ? 'Carrito, 1 unidad' : `Carrito, ${units} unidades`;
  return (
    <NavLink to="/carrito" aria-label={label}>
      Carrito
      {units > 0 && (
        <span className="layout__badge" aria-hidden="true">
          {units}
        </span>
      )}
    </NavLink>
  );
}

function Layout() {
  return (
    <div className="layout">
      <header className="layout__header">
        <div className="layout__brand">
          <span className="layout__logo">Q</span>
          <div>
            <strong>Quiz Center</strong>
            <small>Cliente React · API Django REST</small>
          </div>
        </div>
        <nav className="layout__nav">
          <NavLink to="/catalogo">Catálogo</NavLink>
          <CartLink />
          <NavLink to="/mis-pedidos">Mis pedidos</NavLink>
          {/* Lab 12 quizzes stay reachable; "Nuevo examen" is on that page. */}
          <NavLink to="/exams" className={({ isActive }) => `layout__nav-secondary${isActive ? ' active' : ''}`}>
            Exámenes
          </NavLink>
        </nav>
        <SessionMenu />
      </header>
      <main className="layout__main">
        <Outlet />
      </main>
      <footer className="layout__footer">
        API: <code>{API_BASE_URL}</code>
      </footer>
    </div>
  );
}

export default Layout;
