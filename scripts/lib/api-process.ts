// Starts the built API (apps/api/dist) as a child process and waits for /api/health.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

export type Phase = 'baseline' | 'fixed';
export const API_PORT = 3445;
const apiDir = fileURLToPath(new URL('../../apps/api/', import.meta.url));

/**
 * Fails if anything listens on the port. Checks the wildcard address and 127.0.0.1 separately:
 * on Windows a wildcard listen succeeds even when another process holds 127.0.0.1 only, and the
 * benches and the Vite proxy connect to 127.0.0.1.
 */
export async function assertPortFree(port: number): Promise<void> {
  for (const host of [undefined, '127.0.0.1']) {
    await new Promise<void>((resolve, reject) => {
      const srv = createServer();
      srv.once('error', () => reject(new Error(`port ${port} in use`)));
      srv.listen(port, host, () => srv.close(() => resolve()));
    });
  }
}

export async function startApi(opts: { phase: Phase; logRequests: boolean }): Promise<{ stop(): Promise<void>; baseUrl: string }> {
  await assertPortFree(API_PORT);
  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: apiDir,
    env: { ...process.env, PORT: String(API_PORT), CATALOGUE_QUERY: opts.phase, LOG_REQUESTS: opts.logRequests ? '1' : '0' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const baseUrl = `http://127.0.0.1:${API_PORT}`; // one address for API, benches and proxy
  let exited = false;
  child.once('exit', () => (exited = true));

  const deadline = Date.now() + 30_000;
  for (;;) {
    if (exited) throw new Error(`API exited during startup (CATALOGUE_QUERY=${opts.phase})`);
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) break;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) {
      child.kill();
      throw new Error('API did not become healthy within 30 s');
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return {
    baseUrl,
    stop: () =>
      new Promise<void>((resolve) => {
        if (exited) return resolve();
        child.once('exit', () => resolve());
        child.kill();
      }),
  };
}
