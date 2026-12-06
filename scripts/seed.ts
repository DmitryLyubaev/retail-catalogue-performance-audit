// Seeds one or both catalogue databases from the deterministic generator and checks (or writes)
// their fingerprints. Usage: npm run seed -- [--catalogue large|small|both] [--write-fingerprints]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { CATEGORIES } from '@rcpa/shared';
import { CATALOGUES, withClient, type CatalogueId } from './lib/db.ts';
import { computeFingerprint, type Fingerprint } from './lib/fingerprint.ts';

export const SEED = 'rcpa-v1';
export const PRODUCT_COUNTS: Record<CatalogueId, number> = { large: 30_000, small: 1_500 };

const root = new URL('../', import.meta.url);
const sql = (name: string) => readFileSync(new URL(`db/${name}`, root), 'utf8');
const fingerprintFile = new URL('db/fingerprints.json', root);

async function seedOne(c: CatalogueId): Promise<Fingerprint> {
  const started = performance.now();
  const fp = await withClient(c, async (q) => {
    await q.query(`SET rcpa.seed = '${SEED}'`);
    await q.query(sql('schema.sql'));
    await q.query(sql('seed.sql'));
    for (const cat of CATEGORIES) {
      await q.query('INSERT INTO categories (id, slug, name) VALUES ($1, $2, $3)', [cat.id, cat.slug, cat.name]);
    }
    await q.query('SELECT seed_catalogue($1)', [PRODUCT_COUNTS[c]]);
    await q.query(sql('edge-cases.sql'));
    await q.query(sql('constraints.sql'));
    await q.query('VACUUM ANALYZE');
    return computeFingerprint(q);
  });
  const secs = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`catalogue_${c}: seeded ${fp.products.rows} products, ${fp.stock.rows} stock rows in ${secs} s`);
  return fp;
}

async function main() {
  const { values } = parseArgs({
    options: {
      catalogue: { type: 'string', default: 'both' },
      'write-fingerprints': { type: 'boolean', default: false },
    },
  });
  const targets = values.catalogue === 'both' ? CATALOGUES : [values.catalogue as CatalogueId];
  if (!targets.every((t) => CATALOGUES.includes(t))) throw new Error(`unknown catalogue: ${values.catalogue}`);

  const expected: Partial<Record<CatalogueId, Fingerprint>> = existsSync(fingerprintFile)
    ? JSON.parse(readFileSync(fingerprintFile, 'utf8'))
    : {};
  let mismatch = false;
  for (const c of targets) {
    const fp = await seedOne(c);
    if (values['write-fingerprints']) {
      expected[c] = fp;
    } else if (JSON.stringify(fp) !== JSON.stringify(expected[c])) {
      console.error(`catalogue_${c}: fingerprint does not match db/fingerprints.json`);
      mismatch = true;
    } else {
      console.log(`catalogue_${c}: fingerprint matches`);
    }
  }
  if (values['write-fingerprints']) {
    writeFileSync(fingerprintFile, JSON.stringify(expected, null, 2) + '\n');
    console.log('wrote db/fingerprints.json');
  }
  if (mismatch) process.exit(1);
}

await main();
