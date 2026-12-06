import type { OnApplicationShutdown, Provider } from '@nestjs/common';
import { Pool } from 'pg';
import type { CatalogueId } from '@rcpa/shared';
import { CONFIG, type ApiConfig } from '../config';

export const POOLS = Symbol('POOLS');
export type Pools = Record<CatalogueId, Pool>;

export const poolsProvider: Provider = {
  provide: POOLS,
  inject: [CONFIG],
  useFactory: (config: ApiConfig): Pools => ({
    large: new Pool({ connectionString: config.databaseUrls.large, max: 4 }),
    small: new Pool({ connectionString: config.databaseUrls.small, max: 4 }),
  }),
};

export class PoolsShutdown implements OnApplicationShutdown {
  constructor(private readonly pools: Pools) {}
  async onApplicationShutdown(): Promise<void> {
    await Promise.all(Object.values(this.pools).map((p) => p.end()));
  }
}
