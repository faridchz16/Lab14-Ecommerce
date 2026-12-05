import { describe, expect, it } from 'vitest';
import { CART_ACTIONS, cartReducer, cartTotals, EMPTY_CART, lineSubtotal, sanitizeCart } from './cartReducer.js';

const mouse = { id: 1, name: 'Mouse', price: '49.90', stock: 3, image: 'http://x/mouse.png' };
const cable = { id: 2, name: 'Cable USB', price: '0.10', stock: 10, image: null };
const soldOut = { id: 3, name: 'Agotado', price: '5.00', stock: 0, image: null };

const add = (state, product, quantity) => cartReducer(state, { type: CART_ACTIONS.ADD, product, quantity });
const setQuantity = (state, productId, quantity) =>
  cartReducer(state, { type: CART_ACTIONS.SET_QUANTITY, productId, quantity });

describe('cartReducer add', () => {
  it('adds a new line with a snapshot of the product', () => {
    expect(add(EMPTY_CART, mouse).items).toEqual([
      { productId: 1, name: 'Mouse', price: '49.90', image: 'http://x/mouse.png', stock: 3, quantity: 1 },
    ]);
  });

  it('adds to the existing line instead of duplicating it', () => {
    const state = add(add(EMPTY_CART, mouse), mouse);
    expect(state.items).toHaveLength(1);
    expect(state.items[0].quantity).toBe(2);
  });

  it('accepts a quantity', () => {
    expect(add(EMPTY_CART, cable, 4).items[0].quantity).toBe(4);
  });

  it('never goes over the stock', () => {
    const state = add(add(EMPTY_CART, mouse, 2), mouse, 5);
    expect(state.items[0].quantity).toBe(3);
  });

  it('returns the same state at the stock limit', () => {
    const full = add(EMPTY_CART, mouse, 3);
    expect(add(full, mouse)).toBe(full);
  });

  it('does not add a sold-out product', () => {
    expect(add(EMPTY_CART, soldOut)).toBe(EMPTY_CART);
  });

  it.each([0, -2, Number.NaN])('ignores a quantity of %s', (quantity) => {
    expect(add(EMPTY_CART, mouse, quantity)).toBe(EMPTY_CART);
  });

  it('refreshes price and stock with the latest product data', () => {
    const state = add(add(EMPTY_CART, mouse), { ...mouse, price: '45.00', stock: 1 });
    expect(state.items[0]).toMatchObject({ price: '45.00', stock: 1, quantity: 1 });
  });

  it('keeps the order in which products were added', () => {
    const state = add(add(add(EMPTY_CART, mouse), cable), mouse);
    expect(state.items.map((item) => item.productId)).toEqual([1, 2]);
  });
});

describe('cartReducer setQuantity, remove and clear', () => {
  const base = add(add(EMPTY_CART, mouse), cable, 2);

  it('sets the quantity of a line', () => {
    expect(setQuantity(base, 2, 7).items[1].quantity).toBe(7);
  });

  it('limits the quantity to the stock', () => {
    expect(setQuantity(base, 1, 99).items[0].quantity).toBe(3);
  });

  it('keeps at least one unit (removing is explicit)', () => {
    expect(setQuantity(base, 2, 0).items[1].quantity).toBe(1);
    expect(setQuantity(base, 2, -5).items[1].quantity).toBe(1);
  });

  it('truncates decimals', () => {
    expect(setQuantity(base, 2, '3.7').items[1].quantity).toBe(3);
  });

  it('ignores an unknown product', () => {
    expect(setQuantity(base, 99, 2)).toBe(base);
  });

  it('removes a line', () => {
    expect(cartReducer(base, { type: CART_ACTIONS.REMOVE, productId: 1 }).items.map((i) => i.productId)).toEqual([2]);
  });

  it('removing an unknown product keeps the same state', () => {
    expect(cartReducer(base, { type: CART_ACTIONS.REMOVE, productId: 99 })).toBe(base);
  });

  it('clears the cart', () => {
    expect(cartReducer(base, { type: CART_ACTIONS.CLEAR })).toEqual(EMPTY_CART);
  });

  it('ignores unknown actions', () => {
    expect(cartReducer(base, { type: 'nope' })).toBe(base);
  });
});

describe('cart totals', () => {
  it('counts units and sums subtotals without floating point drift', () => {
    const state = add(add(EMPTY_CART, cable, 3), mouse, 2);
    expect(lineSubtotal(state.items[0])).toBe(0.3);
    expect(cartTotals(state)).toEqual({ units: 5, total: 100.1 });
  });

  it('is zero for an empty cart', () => {
    expect(cartTotals(EMPTY_CART)).toEqual({ units: 0, total: 0 });
  });
});

describe('sanitizeCart', () => {
  const valid = { productId: 1, name: 'Mouse', price: '49.90', image: null, stock: 3, quantity: 2 };

  it.each([null, 'texto', 42, {}, { items: 'no' }])('gives an empty cart for %j', (data) => {
    expect(sanitizeCart(data)).toEqual(EMPTY_CART);
  });

  it('keeps valid lines', () => {
    expect(sanitizeCart({ items: [valid] })).toEqual({ items: [valid] });
  });

  it('drops invalid or duplicated lines', () => {
    const data = {
      items: [
        valid,
        { ...valid },
        { ...valid, productId: '2' },
        { ...valid, productId: 3, name: 5 },
        { ...valid, productId: 4, price: 'gratis' },
        { ...valid, productId: 5, price: '-1' },
        { ...valid, productId: 6, quantity: 0 },
        { ...valid, productId: 7, stock: 0 },
        null,
      ],
    };
    expect(sanitizeCart(data).items.map((item) => item.productId)).toEqual([1]);
  });

  it('limits stored quantities to the stored stock', () => {
    expect(sanitizeCart({ items: [{ ...valid, quantity: 50 }] }).items[0].quantity).toBe(3);
  });
});
