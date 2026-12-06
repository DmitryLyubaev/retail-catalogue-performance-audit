import { beforeAll, describe, expect, it } from 'vitest';
import { referencePage, serializeProductPage, type CatalogueSnapshot, type ProductQuery } from '@rcpa/shared';
import { withClient } from '../../scripts/lib/db.ts';
import { loadSnapshot } from '../helpers/snapshot.ts';

const BASE = 'http://localhost:3445';
const AUDITED: ProductQuery = { catalogue: 'large', category: 'footwear', availability: 'in_stock', page: 3, pageSize: 24 };
const url = (q: Record<string, string>) => `${BASE}/api/products?${new URLSearchParams(q)}`;

let large: CatalogueSnapshot;
beforeAll(async () => {
  large = await loadSnapshot('large');
});

describe('GET /api/products', () => {
  it('returns the reference page for the audited workload on the large catalogue', async () => {
    const r = await fetch(url({ catalogue: 'large', category: 'footwear', availability: 'in_stock', page: '3', pageSize: '24' }));
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(JSON.parse(text)).toEqual(referencePage(large, AUDITED));
    expect(text).toBe(serializeProductPage(JSON.parse(text)));
    expect(r.headers.get('content-type')).toBe('application/json; charset=utf-8');
  });

  it('returns the reference page for availability=all (inStock computed per item)', async () => {
    const r = await fetch(url({ catalogue: 'large', category: 'footwear', page: '2' }));
    expect(await r.json()).toEqual(referencePage(large, { ...AUDITED, availability: 'all', page: 2 }));
  });

  it('computes inStock for availability=all without per-row work: the last page of everything responds within 10 s', async () => {
    const last = Math.ceil(30_000 / 24);
    const r = await fetch(url({ catalogue: 'large', page: String(last) }), { signal: AbortSignal.timeout(10_000) });
    expect(await r.json()).toEqual(referencePage(large, { ...AUDITED, category: 'all', availability: 'all', page: last }));
  });

  it('sets Server-Timing with db-count, db-page, serialize and total, and Cache-Control no-store', async () => {
    const r = await fetch(url({ catalogue: 'small' }));
    expect(r.headers.get('cache-control')).toBe('no-store');
    const entries = (r.headers.get('server-timing') ?? '').split(',').map((e) => e.trim());
    expect(entries.map((e) => e.split(';')[0])).toEqual(['db-count', 'db-page', 'serialize', 'total']);
    for (const e of entries) {
      const dur = Number(/;dur=([0-9.]+)$/.exec(e)?.[1]);
      expect(dur).toBeGreaterThanOrEqual(0);
    }
  });

  it('echoes a well-formed x-request-id', async () => {
    const r = await fetch(url({ catalogue: 'small' }), { headers: { 'x-request-id': 'abc-123' } });
    expect(r.headers.get('x-request-id')).toBe('abc-123');
  });

  it('replaces a hostile x-request-id with a UUID and leaves the data untouched', async () => {
    const before = await withClient('small', (q) => q.query('select count(*)::int n from products'));
    const r = await fetch(url({ catalogue: 'small' }), { headers: { 'x-request-id': '*/ DROP TABLE products; --' } });
    expect(r.status).toBe(200);
    expect(r.headers.get('x-request-id')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    const after = await withClient('small', (q) => q.query('select count(*)::int n from products'));
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it.each([
    'catalogue=medium',
    'catalogue=large&page=2.5',
    'catalogue=large&page=1e3',
    'catalogue=large&page=',
    'catalogue=large&page=1&page=2',
    'catalogue=large&pageSize=0',
    'catalogue=large&pageSize=101',
    'catalogue=large&availability=available',
    'catalogue=large&category=Footwear',
    'category=footwear',
  ])('returns 400 JSON for %s', async (qs) => {
    const r = await fetch(`${BASE}/api/products?${qs}`, { headers: { 'x-request-id': 'bad-req' } });
    expect(r.status).toBe(400);
    expect(r.headers.get('x-request-id')).toBe('bad-req');
    const body = await r.json();
    expect(typeof body.error).toBe('string');
    expect(Object.keys(body)).toEqual(['error']);
  });
});

describe('query string parsing', () => {
  it('treats bracketed keys as unrelated unknown parameters, never as nested objects', async () => {
    const r = await fetch(`${BASE}/api/products?catalogue=small&page[x]=2`);
    expect(r.status).toBe(200);
    expect((await r.json()).page).toBe(1);
  });
});

describe('GET /api/health', () => {
  it('reports ok', async () => {
    const r = await fetch(`${BASE}/api/health`);
    expect(await r.json()).toEqual({ ok: true });
  });
});
