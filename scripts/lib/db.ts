import pg from 'pg';
import { CATALOGUE_IDS, type CatalogueId } from '@rcpa/shared';

export type { CatalogueId };
export const CATALOGUES: readonly CatalogueId[] = CATALOGUE_IDS;

export function databaseUrl(c: CatalogueId): string {
  const env = c === 'large' ? process.env.DATABASE_URL_LARGE : process.env.DATABASE_URL_SMALL;
  return env ?? `postgres://rcpa:rcpa@localhost:55445/catalogue_${c}`;
}

export async function withClient<T>(c: CatalogueId, fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: databaseUrl(c) });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}
