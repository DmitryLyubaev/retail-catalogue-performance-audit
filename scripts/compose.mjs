// Runs `docker compose <args>`; falls back to `wsl docker compose` on Windows hosts where
// Docker Engine lives only inside WSL.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function composeCommand() {
  const native = spawnSync('docker', ['version'], { stdio: 'ignore', cwd: root });
  if (!native.error && native.status === 0) return ['docker', ['compose']];
  if (process.platform === 'win32') return ['wsl', ['docker', 'compose']];
  throw new Error('docker is not available');
}

export function docker(args, opts = {}) {
  const [cmd, prefix] = composeCommand();
  return spawnSync(cmd, [...prefix.slice(0, -1), ...args], { cwd: root, encoding: 'utf8', ...opts });
}

export function compose(args, opts = {}) {
  const [cmd, prefix] = composeCommand();
  return spawnSync(cmd, [...prefix, ...args], { cwd: root, encoding: 'utf8', ...opts });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = compose(process.argv.slice(2), { stdio: 'inherit' });
  if (r.error) {
    console.error(r.error.message);
    process.exit(1);
  }
  process.exit(r.status ?? 1);
}
