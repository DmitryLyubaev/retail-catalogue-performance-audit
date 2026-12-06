import type { CatalogueId } from '@rcpa/shared';
import { QUERY_VARIANTS, type QueryVariant } from './catalogue/sql';

export interface ApiConfig {
  port: number;
  databaseUrls: Record<CatalogueId, string>;
  catalogueQuery: QueryVariant;
  logRequests: boolean;
}

export const CONFIG = Symbol('CONFIG');

export function loadConfig(env: NodeJS.ProcessEnv): ApiConfig {
  const catalogueQuery = env.CATALOGUE_QUERY ?? 'fixed';
  if (!(QUERY_VARIANTS as readonly string[]).includes(catalogueQuery)) {
    throw new Error(`CATALOGUE_QUERY must be one of: ${QUERY_VARIANTS.join(', ')} (got ${catalogueQuery})`);
  }
  return {
    port: Number(env.PORT ?? 3445),
    databaseUrls: {
      large: env.DATABASE_URL_LARGE ?? 'postgres://rcpa:rcpa@localhost:55445/catalogue_large',
      small: env.DATABASE_URL_SMALL ?? 'postgres://rcpa:rcpa@localhost:55445/catalogue_small',
    },
    catalogueQuery: catalogueQuery as QueryVariant,
    logRequests: env.LOG_REQUESTS === '1',
  };
}
