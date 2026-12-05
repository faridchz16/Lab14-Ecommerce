/* eslint-disable react-refresh/only-export-components --
   CartProvider and useCart live together on purpose, like AuthContext. */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from 'react';
import { CART_ACTIONS, cartReducer, cartTotals, EMPTY_CART, sanitizeCart } from './cartReducer.js';

export const CART_STORAGE_KEY = 'tienda.cart';

const CartContext = createContext(null);

/** Initial state from localStorage; broken or blocked storage -> empty cart. */
export function loadCart() {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    return raw ? sanitizeCart(JSON.parse(raw)) : EMPTY_CART;
  } catch {
    return EMPTY_CART;
  }
}

function storeCart(state) {
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Without storage the cart still works until the tab is reloaded.
  }
}

/**
 * One cart for the whole app (every screen reads the same state). It is
 * saved to localStorage on every change and restored when the app loads.
 */
export function CartProvider({ children }) {
  const [state, dispatch] = useReducer(cartReducer, undefined, loadCart);

  useEffect(() => {
    storeCart(state);
  }, [state]);

  // Another tab changed the cart: show the same contents here.
  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === CART_STORAGE_KEY || event.key === null) {
        dispatch({ type: CART_ACTIONS.REPLACE, state: loadCart() });
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const add = useCallback((product, quantity = 1) => dispatch({ type: CART_ACTIONS.ADD, product, quantity }), []);
  const setQuantity = useCallback(
    (productId, quantity) => dispatch({ type: CART_ACTIONS.SET_QUANTITY, productId, quantity }),
    [],
  );
  const remove = useCallback((productId) => dispatch({ type: CART_ACTIONS.REMOVE, productId }), []);
  const clear = useCallback(() => dispatch({ type: CART_ACTIONS.CLEAR }), []);

  const value = useMemo(() => {
    const { units, total } = cartTotals(state);
    const quantityOf = (productId) => state.items.find((item) => item.productId === productId)?.quantity ?? 0;
    return { items: state.items, units, total, quantityOf, add, setQuantity, remove, clear };
  }, [state, add, setQuantity, remove, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart debe usarse dentro de <CartProvider>.');
  }
  return context;
}
