import { describe, expect, it } from 'vitest';
import { serializeProductPage, type ProductPage } from '@rcpa/shared';

describe('serializeProductPage', () => {
  it('emits keys in a fixed order with no whitespace, whatever order the objects were built in', () => {
    const page = {
      totalPages: 1,
      pageSize: 24,
      page: 1,
      total: 1,
      items: [
        { inStock: true, description: 'd "quoted"', categorySlug: 'footwear', priceCents: 4999, name: 'Aardvark Trail Runner', id: 900001 },
      ],
    } as ProductPage;
    expect(serializeProductPage(page)).toBe(
      '{"items":[{"id":900001,"name":"Aardvark Trail Runner","priceCents":4999,"categorySlug":"footwear",' +
        '"description":"d \\"quoted\\"","inStock":true}],"total":1,"page":1,"pageSize":24,"totalPages":1}',
    );
  });
});
