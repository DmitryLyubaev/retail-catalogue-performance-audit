import { describe, expect, it } from 'vitest';
import type { ProductPage } from '@rcpa/shared';

const BASE = 'http://127.0.0.1:3445';
const get = async (qs: string): Promise<ProductPage> => (await fetch(`${BASE}/api/products?${qs}`)).json();

describe.each(['large', 'small'])('edge cases on the %s catalogue', (catalogue) => {
  it('orders duplicate names by id across a page boundary without overlap or gaps', async () => {
    const p1 = await get(`catalogue=${catalogue}&category=footwear&availability=in_stock&pageSize=2&page=1`);
    const p2 = await get(`catalogue=${catalogue}&category=footwear&availability=in_stock&pageSize=2&page=2`);
    expect(p1.items.map((i) => i.id)).toEqual([900001, 900002]);
    expect(p2.items[0].id).toBe(900003);
  });

  it('classifies fully reserved, no-variant and no-stock products as out of stock, and the last unit as in stock', async () => {
    const all = await get(`catalogue=${catalogue}&category=footwear&availability=out_of_stock&pageSize=100&page=1`);
    const ids = new Set<number>();
    for (let page = 1; page <= all.totalPages; page++) {
      const p = await get(`catalogue=${catalogue}&category=footwear&availability=out_of_stock&pageSize=100&page=${page}`);
      p.items.forEach((i) => ids.add(i.id));
    }
    expect(ids.has(900004) && ids.has(900006) && ids.has(900007)).toBe(true);
    expect(ids.has(900005)).toBe(false);
  });

  it('returns an empty page with zero totals for the empty category', async () => {
    expect(await get(`catalogue=${catalogue}&category=gift-cards`)).toEqual({
      items: [], total: 0, page: 1, pageSize: 24, totalPages: 0,
    });
  });
});
