import apiClient from './apiClient.js';
import { cleanParams } from './requestUtils.js';

const ORDERS_PATH = '/orders/';

/**
 * Order endpoints. The server sets unit prices, total, status and stock;
 * the client only sends which products and how many.
 */
export const orderService = {
  /**
   * POST /api/orders/ with { items: [{ product_id, quantity }] }.
   * lines: [{ productId, quantity }] (cart items work as they are).
   * 201 -> the created order; 409 -> { detail, items: [{ product_id, message, ... }] }.
   */
  async create(lines) {
    const items = lines.map(({ productId, quantity }) => ({ product_id: productId, quantity }));
    const response = await apiClient.post(ORDERS_PATH, { items });
    return response.data;
  },

  /** GET /api/orders/?page= : orders of the logged-in user, newest first. */
  async list({ page = 1, signal } = {}) {
    const response = await apiClient.get(ORDERS_PATH, { params: cleanParams({ page }), signal });
    return response.data;
  },
};

export default orderService;
