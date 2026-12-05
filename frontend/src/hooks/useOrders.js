import { useCallback, useEffect, useState } from 'react';
import { parseApiError } from '../services/errors.js';
import { orderService } from '../services/orderService.js';

/**
 * Loads a page of the user's orders with the three states of the request:
 * isLoading, data (DRF envelope) and error. Same pattern as useProducts.
 */
export function useOrders({ page = 1 } = {}) {
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState({ key: null, data: null, error: null });

  const requestKey = JSON.stringify([page, reloadKey]);
  const isLoading = result.key !== requestKey;

  useEffect(() => {
    const controller = new AbortController();
    orderService
      .list({ page, signal: controller.signal })
      .then((payload) => setResult({ key: requestKey, data: payload, error: null }))
      .catch((err) => {
        const parsed = parseApiError(err);
        if (parsed) {
          setResult({ key: requestKey, data: null, error: parsed });
        }
      });
    return () => controller.abort();
  }, [page, requestKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  return { data: result.data, isLoading, error: isLoading ? null : result.error, reload };
}
