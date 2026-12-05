import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CART_STORAGE_KEY, CartProvider, loadCart, useCart } from './CartContext.jsx';

const mouse = { id: 1, name: 'Mouse', price: '49.90', stock: 3, image: null };
const wrapper = ({ children }) => <CartProvider>{children}</CartProvider>;
const stored = () => JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY));

describe('CartProvider persistence', () => {
  it('saves the cart in localStorage on every change', () => {
    const { result } = renderHook(() => useCart(), { wrapper });

    act(() => result.current.add(mouse));
    expect(stored().items[0]).toMatchObject({ productId: 1, quantity: 1 });

    act(() => result.current.setQuantity(1, 3));
    expect(stored().items[0].quantity).toBe(3);

    act(() => result.current.remove(1));
    expect(stored().items).toEqual([]);
  });

  it('keeps the cart after unmounting and mounting again (reload)', () => {
    const first = renderHook(() => useCart(), { wrapper });
    act(() => first.result.current.add(mouse, 2));
    first.unmount();

    const second = renderHook(() => useCart(), { wrapper });

    expect(second.result.current.items).toEqual([expect.objectContaining({ productId: 1, quantity: 2 })]);
    expect(second.result.current.units).toBe(2);
    expect(second.result.current.total).toBe(99.8);
  });

  it('ignores broken JSON and starts empty', () => {
    window.localStorage.setItem(CART_STORAGE_KEY, '{"items": [ roto');

    const { result } = renderHook(() => useCart(), { wrapper });

    expect(result.current.items).toEqual([]);
    expect(result.current.units).toBe(0);
  });

  it('starts empty when storage is blocked', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(loadCart()).toEqual({ items: [] });
    spy.mockRestore();
  });

  it('follows changes made in another tab', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    window.localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({ items: [{ productId: 9, name: 'Teclado', price: '10.00', image: null, stock: 5, quantity: 4 }] }),
    );

    act(() => window.dispatchEvent(new StorageEvent('storage', { key: CART_STORAGE_KEY })));

    expect(result.current.units).toBe(4);
  });
});

describe('useCart', () => {
  it('exposes quantityOf and clear', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.add(mouse, 2));
    expect(result.current.quantityOf(1)).toBe(2);
    expect(result.current.quantityOf(99)).toBe(0);

    act(() => result.current.clear());
    expect(result.current.items).toEqual([]);
  });

  it('shares one cart between every component under the provider', () => {
    function AddButton() {
      const { add } = useCart();
      return (
        <button type="button" onClick={() => add(mouse)}>
          agregar
        </button>
      );
    }
    function Counter() {
      return <p>unidades: {useCart().units}</p>;
    }
    render(
      <CartProvider>
        <AddButton />
        <Counter />
      </CartProvider>,
    );

    act(() => screen.getByRole('button').click());

    expect(screen.getByText('unidades: 1')).toBeInTheDocument();
  });

  it('explains the mistake outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useCart())).toThrow(/CartProvider/);
  });
});
