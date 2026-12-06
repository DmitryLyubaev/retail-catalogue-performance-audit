// The machine and database settings a measurement ran on (no hostnames or user names).
import os from 'node:os';
import { docker } from '../compose.mjs';
import { withClient } from '../lib/db.ts';

const SETTINGS = ['shared_buffers', 'work_mem', 'effective_cache_size', 'jit', 'random_page_cost', 'max_parallel_workers_per_gather'];

export interface MachineInfo {
  cpu: { model: string; count: number };
  memoryGiB: number;
  os: string;
  node: string;
  postgres: { version: string; settings: Record<string, string> };
  docker: { serverVersion: string | null; otherRunningContainers: number | null };
}

export async function machineInfo(): Promise<MachineInfo> {
  const postgres = await withClient('large', async (q) => {
    const version = (await q.query<{ v: string }>('select version() as v')).rows[0].v;
    const rows = (await q.query<{ name: string; setting: string; unit: string | null }>(
      'select name, setting, unit from pg_settings where name = any($1) order by name',
      [SETTINGS],
    )).rows;
    return { version, settings: Object.fromEntries(rows.map((r) => [r.name, r.unit ? `${r.setting} ${r.unit}` : r.setting])) };
  });

  let serverVersion: string | null = null;
  let otherRunningContainers: number | null = null;
  if (process.env.CI !== 'true') {
    const v = docker(['version', '--format', '{{.Server.Version}}']);
    if (v.status === 0) serverVersion = v.stdout.trim();
    const ps = docker(['ps', '--format', '{{.Names}}']);
    if (ps.status === 0) {
      otherRunningContainers = ps.stdout.split('\n').filter((n) => n.trim() && !n.startsWith('rcpa-')).length;
    }
  }

  return {
    cpu: { model: os.cpus()[0]?.model.trim() ?? 'unknown', count: os.cpus().length },
    memoryGiB: Math.round((os.totalmem() / 2 ** 30) * 10) / 10,
    os: `${os.type()} ${os.release()} ${os.arch()}`,
    node: process.version,
    postgres,
    docker: { serverVersion, otherRunningContainers },
  };
}
