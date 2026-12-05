import { describe, expect, it } from 'vitest';
import { ERROR_KIND, parseApiError } from './errors.js';

const httpError = (status, data) => ({ response: { status, data } });

describe('parseApiError', () => {
  it('treats a missing response as a network / CORS failure', () => {
    const error = parseApiError({ code: 'ERR_NETWORK', message: 'Network Error' });
    expect(error.kind).toBe(ERROR_KIND.NETWORK);
    expect(error.status).toBeNull();
    expect(error.message).toMatch(/CORS/);
  });

  it('maps DRF 400 bodies to field errors', () => {
    const error = parseApiError(httpError(400, { title: ['El título es obligatorio.'] }));
    expect(error.kind).toBe(ERROR_KIND.VALIDATION);
    expect(error.fieldErrors).toEqual({ title: 'El título es obligatorio.' });
  });

  it('keeps non_field_errors as the general message', () => {
    const error = parseApiError(httpError(400, { non_field_errors: ['Datos inválidos.'] }));
    expect(error.message).toBe('Datos inválidos.');
    expect(error.fieldErrors).toEqual({});
  });

  it.each([401, 403])('maps %i to an authorization error', (status) => {
    const error = parseApiError(httpError(status, { detail: 'Sin credenciales.' }));
    expect(error.kind).toBe(ERROR_KIND.AUTH);
    expect(error.message).toBe('Sin credenciales.');
  });

  it('flattens nested list errors (e.g. items of an order)', () => {
    const error = parseApiError(
      httpError(400, { items: [{}, { product_id: ['El producto 99 no existe.'] }, { quantity: ['Mínimo 1.'] }] }),
    );
    expect(error.fieldErrors).toEqual({ items: 'El producto 99 no existe. Mínimo 1.' });
  });

  it('gives default messages for 401 and 403 without detail', () => {
    expect(parseApiError(httpError(401, {})).message).toBe('Ingresa con tu cuenta para continuar.');
    expect(parseApiError(httpError(403, {})).message).toBe('Tu cuenta no tiene permiso para esta operación.');
  });

  it('maps 409 to a conflict with its per-item messages', () => {
    const items = [{ product_id: 5, message: 'Solo queda 1 unidad de Parlante.' }];
    const error = parseApiError(httpError(409, { detail: 'No hay existencias suficientes.', items }));
    expect(error.kind).toBe(ERROR_KIND.CONFLICT);
    expect(error.message).toBe('No hay existencias suficientes.');
    expect(error.items).toEqual(items);
  });

  it('maps a 409 without items (e.g. category with products)', () => {
    const error = parseApiError(httpError(409, { detail: 'No se puede eliminar.' }));
    expect(error.kind).toBe(ERROR_KIND.CONFLICT);
    expect(error.items).toEqual([]);
  });

  it('maps 5xx to a server error', () => {
    expect(parseApiError(httpError(500, '<html>')).kind).toBe(ERROR_KIND.SERVER);
  });

  it('detects timeouts', () => {
    expect(parseApiError({ code: 'ECONNABORTED' }).kind).toBe(ERROR_KIND.TIMEOUT);
  });

  it('ignores cancelled requests', () => {
    expect(parseApiError({ code: 'ERR_CANCELED' })).toBeNull();
  });
});
