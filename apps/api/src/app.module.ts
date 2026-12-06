import { Module } from '@nestjs/common';
import { CatalogueController } from './catalogue/catalogue.controller';
import { CatalogueRepository } from './catalogue/catalogue.repository';
import { CONFIG, loadConfig } from './config';
import { POOLS, poolsProvider, PoolsShutdown, type Pools } from './db/pools';

@Module({
  controllers: [CatalogueController],
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig(process.env) },
    poolsProvider,
    { provide: PoolsShutdown, inject: [POOLS], useFactory: (pools: Pools) => new PoolsShutdown(pools) },
    CatalogueRepository,
  ],
})
export class AppModule {}
