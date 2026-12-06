// Browser layer: real Chromium page loads of the audited deep link, read from Resource Timing.
import { chromium, type Page } from '@playwright/test';
import { auditedPath, summarize, type CatalogueId, type Stats } from '@rcpa/shared';

export interface BrowserSample {
  /** responseEnd - startTime of the /api/products request */
  requestMs: number;
  /** results-rendered mark, from navigation start */
  renderedMs: number;
  transferSize: number;
  encodedBodySize: number;
  serverTiming: Record<string, number>;
  apiRequests: number;
  requestId: string | null;
}

export interface BrowserBenchResult {
  samples: BrowserSample[];
  request: Stats;
  rendered: Stats;
  apiRequestsPerLoad: number[];
  transferBytes: number;
  encodedBodyBytes: number;
}

/** Loads the audited page once and returns its measurements. */
export async function measureLoad(page: Page, url: string): Promise<BrowserSample> {
  let apiRequests = 0;
  let requestId: string | null = null;
  const onRequest = (r: { url(): string; headers(): Record<string, string> }) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) {
      apiRequests++;
      requestId = r.headers()['x-request-id'] ?? null;
    }
  };
  page.on('request', onRequest);
  try {
    await page.goto(url);
    await page.waitForSelector('table[data-loaded-request-id]', { timeout: 60_000 });
    const m = await page.evaluate(() => {
      const entry = performance
        .getEntriesByType('resource')
        .find((e) => e.name.includes('/api/products')) as PerformanceResourceTiming | undefined;
      const mark = performance.getEntriesByName('results-rendered')[0];
      if (!entry || !mark) throw new Error('missing resource entry or results-rendered mark');
      return {
        requestMs: entry.responseEnd - entry.startTime,
        renderedMs: mark.startTime,
        transferSize: entry.transferSize,
        encodedBodySize: entry.encodedBodySize,
        serverTiming: Object.fromEntries(entry.serverTiming.map((s) => [s.name, s.duration])),
      };
    });
    return { ...m, apiRequests, requestId };
  } finally {
    page.off('request', onRequest);
  }
}

export async function runBrowserBench(opts: { webUrl: string; catalogue: CatalogueId; warmup: number; n: number }): Promise<BrowserBenchResult> {
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext()).newPage();
    const url = `${opts.webUrl}${auditedPath(opts.catalogue)}`;
    for (let i = 0; i < opts.warmup; i++) await measureLoad(page, url);
    const samples: BrowserSample[] = [];
    for (let i = 0; i < opts.n; i++) samples.push(await measureLoad(page, url));
    return {
      samples,
      request: summarize(samples.map((s) => s.requestMs)),
      rendered: summarize(samples.map((s) => s.renderedMs)),
      apiRequestsPerLoad: samples.map((s) => s.apiRequests),
      transferBytes: samples[0].transferSize,
      encodedBodyBytes: samples[0].encodedBodySize,
    };
  } finally {
    await browser.close();
  }
}
