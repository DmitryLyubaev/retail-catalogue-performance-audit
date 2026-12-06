// Records the SHA-256 of every correctness-matrix response body from a running API.
// Usage: tsx scripts/record-hashes.ts --out <file> [--base http://127.0.0.1:3445]
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { loadSnapshot } from '../tests/helpers/snapshot.ts';
import { buildMatrix, queryKey, toSearch } from '../tests/correctness/matrix.ts';

export async function recordHashes(baseUrl: string): Promise<Record<string, string>> {
  const matrix = buildMatrix({ large: await loadSnapshot('large'), small: await loadSnapshot('small') });
  const out: Record<string, string> = {};
  for (const q of matrix) {
    const r = await fetch(`${baseUrl}/api/products?${toSearch(q)}`);
    if (r.status !== 200) throw new Error(`${queryKey(q)}: HTTP ${r.status}`);
    out[queryKey(q)] = createHash('sha256').update(await r.text()).digest('hex');
  }
  return out;
}

export function compareHashes(a: Record<string, string>, b: Record<string, string>): { identical: number; problems: string[] } {
  const problems: string[] = [];
  let identical = 0;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!(key in a) || !(key in b)) problems.push(`${key}: missing in one phase`);
    else if (a[key] !== b[key]) problems.push(`${key}: differs`);
    else identical++;
  }
  return { identical, problems };
}

if (process.argv[1]?.endsWith('record-hashes.ts')) {
  const { values } = parseArgs({ options: { out: { type: 'string' }, base: { type: 'string', default: 'http://127.0.0.1:3445' } } });
  if (!values.out) throw new Error('--out is required');
  const hashes = await recordHashes(values.base!);
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, JSON.stringify(hashes, null, 2) + '\n');
  console.log(`recorded ${Object.keys(hashes).length} response hashes to ${values.out}`);
}
