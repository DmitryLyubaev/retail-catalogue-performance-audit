// Serves the built web app with `vite preview` on port 4445 (proxying /api to 3445).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertPortFree } from './api-process.ts';

export const WEB_PORT = 4445;
const webDir = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const viteBin = fileURLToPath(new URL('../../node_modules/vite/bin/vite.js', import.meta.url));

export async function startWeb(): Promise<{ stop(): Promise<void>; baseUrl: string }> {
  await assertPortFree(WEB_PORT);
  const child = spawn(process.execPath, [viteBin, 'preview', '--port', String(WEB_PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: webDir,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const baseUrl = `http://127.0.0.1:${WEB_PORT}`;
  let exited = false;
  child.once('exit', () => (exited = true));

  const deadline = Date.now() + 30_000;
  for (;;) {
    if (exited) throw new Error('vite preview exited during startup (is apps/web built?)');
    try {
      if ((await fetch(`${baseUrl}/`)).ok) break;
    } catch {
      // not listening yet
    }
    if (Date.now() > deadline) {
      child.kill();
      throw new Error('vite preview did not start within 30 s');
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
