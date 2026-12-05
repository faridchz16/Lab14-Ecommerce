import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from './apiClient.js';
import { orderService } from './orderService.js';

vi.mock('./apiClient.js', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const order = { id: 7, status: 'pending', total: '380.10', items: [] };

describe('orderService', () => {
  beforeEach(() => vi.resetAllMocks());

  it('creates an order sending only product ids and quantities', async () => {
    apiClient.post.mockResolvedValue({ data: order });
    const cartItems = [
      { productId: 5, name: 'Parlante', price: '189.90', image: null, stock: 4, quantity: 2 },
      { productId: 8, name: 'Cable', price: '0.10', image: null, stock: 10, quantity: 3 },
    ];

    const data = await orderService.create(cartItems);

    // No price, subtotal or total leaves the browser: the server computes them.
    expect(apiClient.post).toHaveBeenCalledWith('/orders/', {
      items: [
        { product_id: 5, quantity: 2 },
        { product_id: 8, quantity: 3 },
      ],
    });
    expect(data).toEqual(order);
  });

  it('propagates a 409 from the server', async () => {
    const error = { response: { status: 409, data: { detail: 'Sin stock', items: [] } } };
    apiClient.post.mockRejectedValue(error);

    await expect(orderService.create([{ productId: 1, quantity: 9 }])).rejects.toBe(error);
  });

  it('lists the orders of a page', async () => {
    apiClient.get.mockResolvedValue({ data: { count: 1, next: null, previous: null, results: [order] } });
    const controller = new AbortController();

    const data = await orderService.list({ page: 2, signal: controller.signal });

    expect(apiClient.get).toHaveBeenCalledWith('/orders/', { params: { page: 2 }, signal: controller.signal });
    expect(data.results).toEqual([order]);
  });
});
