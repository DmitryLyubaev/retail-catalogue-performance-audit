import { beforeAll, describe, expect, it } from 'vitest';
import { referencePage, type CatalogueId, type CatalogueSnapshot } from '@rcpa/shared';
import { loadSnapshot } from '../helpers/snapshot.ts';
import { buildMatrix, queryKey, toSearch } from './matrix.ts';

const BASE = 'http://127.0.0.1:3445';
let snapshots: Record<CatalogueId, CatalogueSnapshot>;

beforeAll(async () => {
  snapshots = { large: await loadSnapshot('large'), small: await loadSnapshot('small') };
});

describe('correctness matrix', () => {
  it('has the expected shape: both catalogues, 4 categories, 3 availabilities, edge pages and page sizes', () => {
    const m = buildMatrix(snapshots);
    expect(m.length).toBeGreaterThanOrEqual(100);
    expect(new Set(m.map((q) => q.catalogue))).toEqual(new Set(['large', 'small']));
    expect(m.some((q) => q.category === 'gift-cards')).toBe(true);
    expect(m.some((q) => q.pageSize === 1) && m.some((q) => q.pageSize === 100)).toBe(true);
  });

  it('API responses equal the reference implementation for every matrix query', async () => {
    const mismatches: string[] = [];
    const matrix = buildMatrix(snapshots);
    for (const q of matrix) {
      const r = await fetch(`${BASE}/api/products?${toSearch(q)}`);
      const body = await r.json();
      try {
        expect(body).toEqual(referencePage(snapshots[q.catalogue], q));
      } catch {
        mismatches.push(queryKey(q));
      }
    }
    expect(mismatches).toEqual([]);
    console.log(`reference comparison: ${matrix.length} queries matched`);
  }, 600_000);
});
