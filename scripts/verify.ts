// npm run verify: type-check, unit and database tests, then for every available phase the API and
// correctness tests plus response hashes; with both phases, every hash must match.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CATALOGUES } from './lib/db.ts';
import { startApi } from './lib/api-process.ts';
import { applyPhase, availablePhases, type Phase } from './lib/phase.ts';
import { compareHashes, recordHashes } from './record-hashes.ts';

const run = (cmd: string, env: NodeJS.ProcessEnv = {}) =>
  execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env } });

run('npm run typecheck');
run('npx vitest run --project unit --project db');
run('npm run build:api');

const outDir = 'evidence/_verify';
mkdirSync(outDir, { recursive: true });
const hashes: Partial<Record<Phase, Record<string, string>>> = {};
const phases = availablePhases();

for (const phase of phases) {
  console.log(`\n=== phase: ${phase} ===`);
  for (const c of CATALOGUES) await applyPhase(c, phase);
  run('npx vitest run --project api', { CATALOGUE_QUERY: phase, SKIP_API_BUILD: '1' });
  const api = await startApi({ phase, logRequests: false });
  try {
    hashes[phase] = await recordHashes(api.baseUrl);
  } finally {
    await api.stop();
  }
  writeFileSync(`${outDir}/hashes-${phase}.json`, JSON.stringify(hashes[phase], null, 2) + '\n');
  console.log(`${phase}: recorded ${Object.keys(hashes[phase]!).length} response hashes`);
}

// Leave the databases in the last phase's state, which is the API's default.
if (hashes.baseline && hashes.fixed) {
  const { identical, problems } = compareHashes(hashes.baseline, hashes.fixed);
  if (problems.length) {
    console.error(`before/after hashes differ:\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log(`before/after hashes identical: ${identical}`);
} else {
  console.log(`only ${phases.join(', ')} available: before/after comparison runs once the fix exists`);
}
