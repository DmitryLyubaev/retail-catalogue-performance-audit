import { Inject, Injectable } from '@nestjs/common';
import type { ProductPage, ProductQuery } from '@rcpa/shared';
import { CONFIG, type ApiConfig } from '../config';
import { POOLS, type Pools } from '../db/pools';
import type { Timings } from '../timing/request-context';
import { buildProductSql } from './sql';

interface PageRow {
  id: number;
  name: string;
  price_cents: number;
  slug: string;
  description: string;
  in_stock: boolean;
}

@Injectable()
export class CatalogueRepository {
  constructor(
    @Inject(POOLS) private readonly pools: Pools,
    @Inject(CONFIG) private readonly config: ApiConfig,
  ) {}

  /** Runs the count and page queries sequentially on one pooled connection. */
  async findPage(q: ProductQuery, requestId: string, timings: Timings): Promise<ProductPage> {
    const sql = buildProductSql(this.config.catalogueQuery, q, requestId);
    const client = await this.pools[q.catalogue].connect();
    try {
      const count = await timings.measure('dbCount', () => client.query<{ total: number }>(sql.count));
      const page = await timings.measure('dbPage', () => client.query<PageRow>(sql.page));
      const total = count.rows[0].total;
      return {
        items: page.rows.map((r) => ({
          id: r.id,
          name: r.name,
          priceCents: r.price_cents,
          categorySlug: r.slug,
          description: r.description,
          inStock: r.in_stock,
        })),
        total,
        page: q.page,
        pageSize: q.pageSize,
        totalPages: Math.ceil(total / q.pageSize),
      };
    } finally {
      client.release();
    }
  }
}
