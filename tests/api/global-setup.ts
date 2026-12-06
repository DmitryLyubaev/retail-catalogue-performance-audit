// Builds the API and starts it for the api/correctness test projects. CATALOGUE_QUERY selects the
// phase (default baseline). SKIP_API_BUILD=1 reuses an existing build (used by scripts/verify.ts).
import { execSync } from 'node:child_process';
import { startApi, type Phase } from '../../scripts/lib/api-process.ts';

export default async function setup() {
  if (process.env.SKIP_API_BUILD !== '1') execSync('npm run build:api', { stdio: 'inherit' });
  const api = await startApi({ phase: (process.env.CATALOGUE_QUERY ?? 'baseline') as Phase, logRequests: false });
  return () => api.stop();
}
