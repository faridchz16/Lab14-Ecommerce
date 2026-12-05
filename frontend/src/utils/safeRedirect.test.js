import { describe, expect, it } from 'vitest';
import { DEFAULT_AFTER_LOGIN, safeNextPath } from './safeRedirect.js';

describe('safeNextPath', () => {
  it('keeps internal paths with their query string', () => {
    expect(safeNextPath('/catalogo?categoria=audio&page=2')).toBe('/catalogo?categoria=audio&page=2');
  });

  it.each([null, undefined, '', 'catalogo', '//evil.example', 'https://evil.example', '/\\evil.example'])(
    'falls back for %s',
    (value) => {
      expect(safeNextPath(value)).toBe(DEFAULT_AFTER_LOGIN);
    },
  );

  it('never returns to the login page itself', () => {
    expect(safeNextPath('/ingresar?next=/x')).toBe(DEFAULT_AFTER_LOGIN);
  });
});
