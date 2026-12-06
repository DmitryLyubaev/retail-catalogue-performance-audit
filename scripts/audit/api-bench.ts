// API layer: sequential requests for the audited workload, timed at the client and split by
// the API's Server-Timing header.
import { AUDITED_QUERY, parseServerTiming, summarize, type CatalogueId, type Stats } from '@rcpa/shared';

export interface ApiSample {
  wallMs: number;
  bytes: number;
  timing: Record<string, number>;
}

export interface ApiBenchResult {
  samples: ApiSample[];
  wall: Stats;
  /** db-count + db-page */
  db: Stats;
  dbCount: Stats;
  dbPage: Stats;
  serialize: Stats;
  total: Stats;
  bytes: number;
}

export function auditedApiUrl(baseUrl: string, catalogue: CatalogueId): string {
  const q = AUDITED_QUERY;
  return `${baseUrl}/api/products?catalogue=${catalogue}&category=${q.category}&availability=${q.availability}&page=${q.page}&pageSize=${q.pageSize}`;
}

async function one(url: string, requestId: string): Promise<ApiSample> {
  const t = performance.now();
  const r = await fetch(url, { headers: { 'x-request-id': requestId } });
  const text = await r.text();
  const wallMs = performance.now() - t;
  if (r.status !== 200) throw new Error(`HTTP ${r.status} from ${url}`);
  return { wallMs, bytes: Buffer.byteLength(text), timing: parseServerTiming(r.headers.get('server-timing')) };
}

export async function runApiBench(opts: { baseUrl: string; catalogue: CatalogueId; warmup: number; n: number }): Promise<ApiBenchResult> {
  const url = auditedApiUrl(opts.baseUrl, opts.catalogue);
  for (let i = 0; i < opts.warmup; i++) await one(url, `warmup-${i}`);
  const samples: ApiSample[] = [];
  for (let i = 0; i < opts.n; i++) samples.push(await one(url, `bench-${i}`));

  const sizes = new Set(samples.map((s) => s.bytes));
  if (sizes.size !== 1) throw new Error(`response size varied between requests: ${[...sizes].join(', ')}`);
  const pick = (name: string) => summarize(samples.map((s) => s.timing[name]));
  return {
    samples,
    wall: summarize(samples.map((s) => s.wallMs)),
    db: summarize(samples.map((s) => s.timing['db-count'] + s.timing['db-page'])),
    dbCount: pick('db-count'),
    dbPage: pick('db-page'),
    serialize: pick('serialize'),
    total: pick('total'),
    bytes: samples[0].bytes,
  };
}
