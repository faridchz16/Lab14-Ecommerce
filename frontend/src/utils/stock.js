// At or below this stock the store warns that few units are left.
export const LOW_STOCK = 3;

/** Level (ok | low | out) and Spanish text for a stock amount. */
export function stockStatus(stock) {
  if (stock <= 0) {
    return { level: 'out', text: 'Agotado' };
  }
  if (stock <= LOW_STOCK) {
    return { level: 'low', text: `Últimas ${stock} ${stock === 1 ? 'unidad' : 'unidades'}` };
  }
  return { level: 'ok', text: `${stock} unidades disponibles` };
}
