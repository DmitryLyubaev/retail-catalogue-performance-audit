import { describe, expect, it } from 'vitest';
import { queryFromSearch, searchFromQuery } from '../../apps/web/src/urlState.ts';

describe('URL state', () => {
  it('round-trips the audited deep link', () => {
    const q = queryFromSearch('?catalogue=large&category=footwear&availability=in_stock&page=3');
    expect(q).toEqual({ catalogue: 'large', category: 'footwear', availability: 'in_stock', page: 3, pageSize: 24 });
    expect(searchFromQuery(q)).toBe('?catalogue=large&category=footwear&availability=in_stock&page=3');
  });

  it('omits default category, availability, page and pageSize but keeps the catalogue', () => {
    expect(searchFromQuery({ catalogue: 'small', category: 'all', availability: 'all', page: 1, pageSize: 24 })).toBe(
      '?catalogue=small',
    );
  });

  it('keeps a page past the end (valid input) for the UI to handle', () => {
    expect(queryFromSearch('?catalogue=small&page=999').page).toBe(999);
  });

  it.each(['', '?', '?catalogue=medium', '?catalogue=large&page=abc', '?category=nope'])(
    'falls back to defaults on the large catalogue for %j',
    (search) => {
      expect(queryFromSearch(search)).toEqual({ catalogue: 'large', category: 'all', availability: 'all', page: 1, pageSize: 24 });
    },
  );

  it('defaults the catalogue to large when only filters are given', () => {
    expect(queryFromSearch('?category=footwear').catalogue).toBe('large');
    expect(queryFromSearch('?category=footwear').category).toBe('footwear');
  });
});
