// Renders an evidence directory's raw JSON into the Markdown tables the report quotes.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Stats } from '@rcpa/shared';
import type { ApiBenchResult } from './api-bench.ts';
import type { BrowserBenchResult } from './browser-bench.ts';
import type { MachineInfo } from './machine.ts';

export interface RunMeta {
  startedAt: string;
  commit: string;
  dirty: boolean;
  phases: string[];
  catalogues: string[];
  smoke: boolean;
  api: { warmup: number; n: number };
  browser: { warmup: number; n: number };
}

const ms = (n: number) => n.toFixed(1);
const read = <T>(dir: string, file: string): T | null =>
  existsSync(join(dir, file)) ? (JSON.parse(readFileSync(join(dir, file), 'utf8')) as T) : null;
const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;

export function machineLine(m: MachineInfo): string {
  return `${m.cpu.model} (${m.cpu.count} logical CPUs), ${m.memoryGiB} GiB RAM, ${m.os}, Node ${m.node}, ${m.postgres.version.split(' on ')[0]}`;
}

export function renderSummary(dir: string): string {
  const meta = read<RunMeta>(dir, 'meta.json');
  const machine = read<MachineInfo>(dir, 'machine.json');
  if (!meta || !machine) throw new Error(`${dir}: meta.json or machine.json missing`);
  const files = readdirSync(dir);
  const runs = meta.catalogues.flatMap((c) => meta.phases.map((p) => ({ c, p })));

  const out: string[] = [];
  out.push(`# Audit run ${basename(dir)}`, '');
  out.push(`- Started: ${meta.startedAt}`);
  out.push(`- Commit: ${meta.commit}${meta.dirty ? ' (working tree had uncommitted changes)' : ''}`);
  out.push(`- Machine: ${machineLine(machine)}`);
  out.push(`- PostgreSQL settings: ${Object.entries(machine.postgres.settings).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  if (machine.docker.otherRunningContainers !== null) {
    out.push(`- Other running containers on the Docker host: ${machine.docker.otherRunningContainers}`);
  }
  out.push(`- Workload: category=footwear, availability=in_stock, page=3, pageSize=24; requests sequential`);
  out.push(`- Samples: API ${meta.api.n} after ${meta.api.warmup} warm-up; browser ${meta.browser.n} after ${meta.browser.warmup} warm-up${meta.smoke ? ' (smoke run: not evidence)' : ''}`);
  out.push(`- Percentiles: nearest-rank. Times in ms.`, '');

  out.push('## API (client wall time per request)', '');
  out.push(row(['Catalogue', 'Phase', 'n', 'p50', 'p95', 'min', 'max', 'db-count p50', 'db-page p50', 'serialize p50', 'Server total p50', 'Body bytes']));
  out.push(row(Array(12).fill('---')));
  for (const { c, p } of runs) {
    const a = read<ApiBenchResult>(dir, `api-${c}-${p}.json`);
    if (!a) continue;
    const w: Stats = a.wall;
    out.push(row([c, p, w.n, ms(w.p50), ms(w.p95), ms(w.min), ms(w.max), ms(a.dbCount.p50), ms(a.dbPage.p50), ms(a.serialize.p50), ms(a.total.p50), a.bytes]));
  }
  out.push('');

  out.push('## Browser (Chromium, /api/products resource timing)', '');
  out.push(row(['Catalogue', 'Phase', 'n', 'request p50', 'request p95', 'request max', 'rendered p50', 'rendered p95', 'API requests per load', 'Transfer bytes']));
  out.push(row(Array(10).fill('---')));
  for (const { c, p } of runs) {
    const b = read<BrowserBenchResult>(dir, `browser-${c}-${p}.json`);
    if (!b) continue;
    const perLoad = [...new Set(b.apiRequestsPerLoad)].join(', ');
    out.push(row([c, p, b.request.n, ms(b.request.p50), ms(b.request.p95), ms(b.request.max), ms(b.rendered.p50), ms(b.rendered.p95), perLoad, b.transferBytes]));
  }
  out.push('');

  const plans = existsSync(join(dir, 'plans')) ? readdirSync(join(dir, 'plans')).sort() : [];
  if (plans.length) {
    out.push('## Database plans (EXPLAIN ANALYZE execution time)', '');
    out.push(row(['Plan file', 'Execution Time ms']));
    out.push(row(['---', '---']));
    for (const f of plans) {
      const text = readFileSync(join(dir, 'plans', f), 'utf8');
      const t = /Execution Time: ([0-9.]+) ms/.exec(text)?.[1] ?? '?';
      out.push(row([`plans/${f}`, t]));
    }
    out.push('');
  }

  const traces = files.filter((f) => /^trace-.*\.json$/.test(f)).sort();
  if (traces.length) {
    out.push('## Traced requests', '');
    for (const f of traces) {
      const t = read<{ requestId: string; serverTiming: Record<string, number>; browser: { requestMs: number }; pgLogLines: string[] }>(dir, f)!;
      out.push(`- ${f}: request ${t.requestId}; browser ${ms(t.browser.requestMs)} ms; Server-Timing ${Object.entries(t.serverTiming).map(([k, v]) => `${k}=${ms(v)}`).join(', ')}; ${t.pgLogLines.length} PostgreSQL log lines`);
    }
    out.push('');
  }

  const hb = read<Record<string, string>>(dir, 'hashes-baseline.json');
  const hf = read<Record<string, string>>(dir, 'hashes-fixed.json');
  if (hb || hf) {
    out.push('## Response hashes', '');
    if (hb && hf) {
      const keys = new Set([...Object.keys(hb), ...Object.keys(hf)]);
      const identical = [...keys].filter((k) => hb[k] !== undefined && hb[k] === hf[k]).length;
      out.push(`- Baseline vs fixed: identical: ${identical} / ${keys.size}`);
    } else {
      out.push(`- Recorded ${Object.keys((hb ?? hf)!).length} response hashes (${hb ? 'baseline' : 'fixed'} only)`);
    }
    out.push('');
  }
  return out.join('\n');
}
