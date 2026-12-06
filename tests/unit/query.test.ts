import { describe, expect, it } from 'vitest';
import { parseProductQuery } from '@rcpa/shared';

describe('parseProductQuery', () => {
  it('applies defaults when only the catalogue is given', () => {
    expect(parseProductQuery({ catalogue: 'large' })).toEqual({
      ok: true,
      query: { catalogue: 'large', category: 'all', availability: 'all', page: 1, pageSize: 24 },
    });
  });

  it('accepts the audited workload', () => {
    expect(
      parseProductQuery({ catalogue: 'small', category: 'footwear', availability: 'in_stock', page: '3', pageSize: '24' }),
    ).toEqual({
      ok: true,
      query: { catalogue: 'small', category: 'footwear', availability: 'in_stock', page: 3, pageSize: 24 },
    });
  });

  it('accepts the empty gift-cards category and the page size bounds', () => {
    expect(parseProductQuery({ catalogue: 'large', category: 'gift-cards' }).ok).toBe(true);
    expect(parseProductQuery({ catalogue: 'large', pageSize: '1' }).ok).toBe(true);
    expect(parseProductQuery({ catalogue: 'large', pageSize: '100' }).ok).toBe(true);
  });

  it.each([
    ['missing catalogue', {}],
    ['unknown catalogue', { catalogue: 'medium' }],
    ['capitalised category', { catalogue: 'large', category: 'Footwear' }],
    ['unknown category', { catalogue: 'large', category: 'shoes' }],
    ['empty category', { catalogue: 'large', category: '' }],
    ['unknown availability', { catalogue: 'large', availability: 'available' }],
    ['fractional page', { catalogue: 'large', page: '2.5' }],
    ['exponent page', { catalogue: 'large', page: '1e3' }],
    ['empty page', { catalogue: 'large', page: '' }],
    ['zero page', { catalogue: 'large', page: '0' }],
    ['negative page', { catalogue: 'large', page: '-1' }],
    ['leading-zero page', { catalogue: 'large', page: '01' }],
    ['repeated page', { catalogue: 'large', page: ['1', '2'] }],
    ['huge page', { catalogue: 'large', page: '99999999999' }],
    ['zero pageSize', { catalogue: 'large', pageSize: '0' }],
    ['pageSize over 100', { catalogue: 'large', pageSize: '101' }],
    ['repeated catalogue', { catalogue: ['large', 'small'] }],
  ])('rejects %s', (_name, raw) => {
    const r = parseProductQuery(raw as Record<string, string | string[] | undefined>);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/\S/);
  });
});
