import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:net';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tsx = fileURLToPath(new URL('../../node_modules/tsx/dist/cli.mjs', import.meta.url));

function audit(args: string[], env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [tsx, 'scripts/audit.ts', ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 120_000,
  });
  return { status: r.status, output: `${r.stdout}\n${r.stderr}` };
}

describe('audit preconditions (stop before measuring anything)', () => {
  it('refuses an unknown phase', () => {
    const r = audit(['--phase', 'turbo', '--smoke']);
    expect(r.status).not.toBe(0);
    expect(r.output).toContain('unknown phase: turbo');
  });

  it('refuses an unreachable or unseeded database', () => {
    const r = audit(['--phase', 'baseline', '--smoke'], {
      DATABASE_URL_SMALL: 'postgres://rcpa:rcpa@127.0.0.1:55445/does_not_exist',
    });
    expect(r.status).not.toBe(0);
    expect(r.output).toContain('catalogue_small: not reachable or not seeded');
  });

  it('refuses data that does not match the committed fingerprint', () => {
    const r = audit(['--phase', 'baseline', '--smoke'], {
      DATABASE_URL_SMALL: 'postgres://rcpa:rcpa@127.0.0.1:55445/catalogue_large',
    });
    expect(r.status).not.toBe(0);
    expect(r.output).toContain('catalogue_small: fingerprint does not match db/fingerprints.json');
  });

  it('refuses to start when the API port is taken', async () => {
    const blocker: Server = createServer();
    await new Promise<void>((resolve) => blocker.listen(3445, resolve));
    try {
      const r = audit(['--phase', 'baseline', '--smoke']);
      expect(r.status).not.toBe(0);
      expect(r.output).toContain('port 3445 in use');
    } finally {
      await new Promise((resolve) => blocker.close(resolve));
    }
  });

  // On Windows a wildcard listen succeeds even when another process holds 127.0.0.1 only,
  // and the benches and the Vite proxy connect to 127.0.0.1.
  it.each([3445, 4445])('refuses to start when port %i is taken on 127.0.0.1 only', async (port) => {
    const blocker: Server = createServer();
    await new Promise<void>((resolve) => blocker.listen(port, '127.0.0.1', resolve));
    try {
      const r = audit(['--phase', 'baseline', '--smoke']);
      expect(r.status).not.toBe(0);
      expect(r.output).toContain(`port ${port} in use`);
    } finally {
      await new Promise((resolve) => blocker.close(resolve));
    }
  });
});
