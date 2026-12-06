// Starts the project's Postgres container (skipped when CI=true, where a service container
// is used) and waits until both catalogue databases accept connections.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { compose } from './compose.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
try {
  process.loadEnvFile(resolve(root, '.env'));
} catch {
  // no .env: defaults apply
}

if (process.env.CI !== 'true') {
  const r = compose(['up', '-d', '--wait'], { stdio: 'inherit' });
  if (r.error || r.status !== 0) {
    console.error('docker compose up failed');
    process.exit(1);
  }
}

const urls = {
  large: process.env.DATABASE_URL_LARGE ?? 'postgres://rcpa:rcpa@localhost:55445/catalogue_large',
  small: process.env.DATABASE_URL_SMALL ?? 'postgres://rcpa:rcpa@localhost:55445/catalogue_small',
};
const deadline = Date.now() + 60_000;
for (const [name, url] of Object.entries(urls)) {
  for (;;) {
    const client = new pg.Client({ connectionString: url });
    try {
      await client.connect();
      await client.query('select 1');
      await client.end();
      console.log(`catalogue_${name}: reachable`);
      break;
    } catch (err) {
      await client.end().catch(() => {});
      if (Date.now() > deadline) {
        console.error(`catalogue_${name}: not reachable within 60s: ${err.message}`);
        process.exit(1);
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}
