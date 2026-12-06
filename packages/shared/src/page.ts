export interface ProductItem {
  id: number;
  name: string;
  priceCents: number;
  categorySlug: string;
  description: string;
  inStock: boolean;
}

export interface ProductPage {
  items: ProductItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Serialises with a fixed key order and no whitespace, so equal pages are byte-identical. */
export function serializeProductPage(p: ProductPage): string {
  return JSON.stringify({
    items: p.items.map((i) => ({
      id: i.id,
      name: i.name,
      priceCents: i.priceCents,
      categorySlug: i.categorySlug,
      description: i.description,
      inStock: i.inStock,
    })),
    total: p.total,
    page: p.page,
    pageSize: p.pageSize,
    totalPages: p.totalPages,
  });
}
