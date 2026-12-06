import { describe, expect, it } from 'vitest';
import { compareCodeUnits, referencePage, type CatalogueSnapshot, type ProductQuery } from '@rcpa/shared';

// Six products in Footwear (category 1) plus one in Outerwear (2).
const snapshot: CatalogueSnapshot = {
  products: [
    { id: 10, categoryId: 1, name: 'Beta Boot', priceCents: 100, description: 'd10' },
    { id: 11, categoryId: 1, name: 'Alpha Boot', priceCents: 200, description: 'd11' }, // duplicate name, higher id
    { id: 3, categoryId: 1, name: 'Alpha Boot', priceCents: 300, description: 'd3' },
    { id: 4, categoryId: 1, name: 'alpha lower', priceCents: 400, description: 'd4' }, // lowercase sorts after uppercase
    { id: 5, categoryId: 1, name: 'Gamma No Variant', priceCents: 500, description: 'd5' },
    { id: 6, categoryId: 1, name: 'Delta Reserved', priceCents: 600, description: 'd6' },
    { id: 7, categoryId: 2, name: 'Coat', priceCents: 700, description: 'd7' },
  ],
  variants: [
    { id: 100, productId: 10 },
    { id: 110, productId: 11 },
    { id: 30, productId: 3 },
    { id: 31, productId: 3 },
    { id: 40, productId: 4 }, // no stock rows
    { id: 60, productId: 6 },
    { id: 70, productId: 7 },
  ],
  stock: [
    { variantId: 100, onHand: 1, reserved: 0 },
    { variantId: 110, onHand: 2, reserved: 1 },
    { variantId: 30, onHand: 0, reserved: 0 },
    { variantId: 31, onHand: 4, reserved: 3 },
    { variantId: 60, onHand: 3, reserved: 3 },
    { variantId: 70, onHand: 9, reserved: 0 },
  ],
};

const q = (over: Partial<ProductQuery>): ProductQuery => ({
  catalogue: 'small', category: 'footwear', availability: 'all', page: 1, pageSize: 24, ...over,
});
const ids = (query: ProductQuery) => referencePage(snapshot, query).items.map((i) => i.id);

describe('referencePage', () => {
  it('sorts by code-unit name order, then id', () => {
    expect(ids(q({}))).toEqual([3, 11, 10, 6, 5, 4]);
  });

  it('filters in stock: any variant with on_hand > reserved', () => {
    expect(ids(q({ availability: 'in_stock' }))).toEqual([3, 11, 10]);
  });

  it('filters out of stock, including no variants, no stock rows and fully reserved', () => {
    expect(ids(q({ availability: 'out_of_stock' }))).toEqual([6, 5, 4]);
  });

  it('includes every category for category=all', () => {
    expect(ids(q({ category: 'all' }))).toEqual([3, 11, 10, 7, 6, 5, 4]);
  });

  it('marks inStock on each item and maps the category slug', () => {
    const page = referencePage(snapshot, q({ category: 'all', pageSize: 2 }));
    expect(page.items).toEqual([
      { id: 3, name: 'Alpha Boot', priceCents: 300, categorySlug: 'footwear', description: 'd3', inStock: true },
      { id: 11, name: 'Alpha Boot', priceCents: 200, categorySlug: 'footwear', description: 'd11', inStock: true },
    ]);
  });

  it('paginates: pageSize 2, page 2 returns the 3rd and 4th products', () => {
    const page = referencePage(snapshot, q({ pageSize: 2, page: 2 }));
    expect(page.items.map((i) => i.id)).toEqual([10, 6]);
    expect(page).toMatchObject({ total: 6, page: 2, pageSize: 2, totalPages: 3 });
  });

  it('returns empty items with the correct total for a page past the end', () => {
    expect(referencePage(snapshot, q({ page: 9 }))).toEqual({ items: [], total: 6, page: 9, pageSize: 24, totalPages: 1 });
  });

  it('returns zero totalPages for an empty result', () => {
    expect(referencePage(snapshot, q({ category: 'gift-cards' }))).toEqual({
      items: [], total: 0, page: 1, pageSize: 24, totalPages: 0,
    });
  });
});

describe('compareCodeUnits', () => {
  it('orders uppercase before lowercase and is consistent', () => {
    expect(compareCodeUnits('Zebra', 'apple')).toBeLessThan(0);
    expect(compareCodeUnits('a', 'a')).toBe(0);
    expect(compareCodeUnits('Aardvark', 'Alpine')).toBeLessThan(0);
  });
});
