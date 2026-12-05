/**
 * Pure cart logic. State: { items: [{ productId, name, price, image, stock, quantity }] }.
 * price is kept as the string DRF sends ("189.90"); stock is the one known
 * when the product was added, so quantities never exceed it. The server
 * checks prices and stock again when the order is created.
 */
export const CART_ACTIONS = {
  ADD: 'add',
  SET_QUANTITY: 'setQuantity',
  REMOVE: 'remove',
  CLEAR: 'clear',
  REPLACE: 'replace',
};

export const EMPTY_CART = { items: [] };

const toInt = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : 0;
};

const clamp = (quantity, stock) => Math.min(Math.max(toInt(quantity), 0), Math.max(toInt(stock), 0));

/** Product of the API -> cart line without quantity. */
function snapshot(product) {
  return {
    productId: product.id,
    name: product.name,
    price: String(product.price),
    image: product.image ?? null,
    stock: Math.max(toInt(product.stock), 0),
  };
}

export function cartReducer(state, action) {
  switch (action.type) {
    case CART_ACTIONS.ADD: {
      const { product } = action;
      const amount = toInt(action.quantity ?? 1);
      if (!product || amount < 1) {
        return state;
      }
      const line = snapshot(product);
      const existing = state.items.find((item) => item.productId === line.productId);
      const quantity = clamp((existing?.quantity ?? 0) + amount, line.stock);
      if (quantity < 1) {
        // Sold out: nothing to add.
        return state;
      }
      const isUnchanged = existing
        && quantity === existing.quantity
        && Object.keys(line).every((key) => line[key] === existing[key]);
      if (isUnchanged) {
        // Already at the stock limit with the same data.
        return state;
      }
      if (existing) {
        // Refresh name, price, image and stock with the latest data seen.
        return {
          items: state.items.map((item) => (item.productId === line.productId ? { ...line, quantity } : item)),
        };
      }
      return { items: [...state.items, { ...line, quantity }] };
    }

    case CART_ACTIONS.SET_QUANTITY: {
      const existing = state.items.find((item) => item.productId === action.productId);
      if (!existing) {
        return state;
      }
      // Below 1 the line stays at 1: removing is an explicit action.
      const quantity = Math.max(clamp(action.quantity, existing.stock), 1);
      if (quantity === existing.quantity || existing.stock < 1) {
        return state;
      }
      return {
        items: state.items.map((item) => (item.productId === action.productId ? { ...item, quantity } : item)),
      };
    }

    case CART_ACTIONS.REMOVE: {
      const items = state.items.filter((item) => item.productId !== action.productId);
      return items.length === state.items.length ? state : { items };
    }

    case CART_ACTIONS.CLEAR:
      return state.items.length === 0 ? state : EMPTY_CART;

    case CART_ACTIONS.REPLACE:
      return action.state;

    default:
      return state;
  }
}

/**
 * Validates data read from localStorage. Anything that is not a valid line
 * is dropped, quantities are kept within the stock, and broken data gives
 * an empty cart instead of an error.
 */
export function sanitizeCart(data) {
  if (!data || !Array.isArray(data.items)) {
    return EMPTY_CART;
  }
  const seen = new Set();
  const items = [];
  for (const raw of data.items) {
    if (
      !raw
      || !Number.isInteger(raw.productId)
      || seen.has(raw.productId)
      || typeof raw.name !== 'string'
      || !Number.isFinite(Number(raw.price))
      || Number(raw.price) < 0
    ) {
      continue;
    }
    const stock = Math.max(toInt(raw.stock), 0);
    const quantity = clamp(raw.quantity, stock);
    if (quantity < 1) {
      continue;
    }
    seen.add(raw.productId);
    items.push({
      productId: raw.productId,
      name: raw.name,
      price: String(raw.price),
      image: typeof raw.image === 'string' ? raw.image : null,
      stock,
      quantity,
    });
  }
  return { items };
}

/** Price in cents, so sums of decimals do not drift (0.1 + 0.2). */
const toCents = (price) => Math.round(Number(price) * 100);

export function lineSubtotal(item) {
  return (toCents(item.price) * item.quantity) / 100;
}

export function cartTotals(state) {
  let units = 0;
  let cents = 0;
  for (const item of state.items) {
    units += item.quantity;
    cents += toCents(item.price) * item.quantity;
  }
  return { units, total: cents / 100 };
}
