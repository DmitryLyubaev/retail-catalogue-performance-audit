// One request followed from the browser, through the API's Server-Timing, to the PostgreSQL log
// lines carrying the same request id. Temporarily logs every statement; always restores it.
import { chromium } from '@playwright/test';
import { auditedPath, type CatalogueId } from '@rcpa/shared';
import { compose } from '../compose.mjs';
import { withClient } from '../lib/db.ts';
import { measureLoad, type BrowserSample } from './browser-bench.ts';

export interface TraceResult {
  requestId: string;
  browser: BrowserSample;
  serverTiming: Record<string, number>;
  pgLogLines: string[];
}

async function setStatementLogging(catalogue: CatalogueId, on: boolean): Promise<void> {
  await withClient(catalogue, async (q) => {
    await q.query(on ? 'ALTER SYSTEM SET log_min_duration_statement = 0' : 'ALTER SYSTEM RESET log_min_duration_statement');
    await q.query('SELECT pg_reload_conf()');
  });
}

export async function captureTrace(opts: { webUrl: string; catalogue: CatalogueId }): Promise<TraceResult> {
  const since = new Date(Date.now() - 1000).toISOString();
  await setStatementLogging(opts.catalogue, true);
  try {
    await new Promise((r) => setTimeout(r, 300)); // let the reload reach the server process
    const browser = await chromium.launch();
    let sample: BrowserSample;
    try {
      const page = await (await browser.newContext()).newPage();
      sample = await measureLoad(page, `${opts.webUrl}${auditedPath(opts.catalogue)}`);
    } finally {
      await browser.close();
    }
    if (!sample.requestId) throw new Error('the browser request carried no x-request-id');
    const requestId = sample.requestId;

    let pgLogLines: string[] = [];
    for (let attempt = 0; attempt < 10 && pgLogLines.length < 2; attempt++) {
      await new Promise((r) => setTimeout(r, 300));
      const logs = compose(['logs', '--no-color', '--no-log-prefix', '--since', since, 'postgres']);
      if (logs.status !== 0) throw new Error(`docker compose logs failed: ${logs.stderr}`);
      pgLogLines = `${logs.stdout}\n${logs.stderr}`.split('\n').filter((l) => l.includes(requestId));
    }
    return { requestId, browser: sample, serverTiming: sample.serverTiming, pgLogLines };
  } finally {
    await setStatementLogging(opts.catalogue, false);
  }
}
