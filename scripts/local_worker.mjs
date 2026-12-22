// Starts `wrangler dev` for scripts that need the real Worker, and stops its whole process group afterwards. Run one at a time: two starting together share .wrangler and one exits.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function startWorker(port, inspectorPort) {
  const base = `http://127.0.0.1:${port}`;
  const server = spawn('npx', ['wrangler', 'dev', '--port', String(port), '--inspector-port', String(inspectorPort)], {
    cwd: ROOT, detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
  });
  const stop = () => {
    try {
      process.kill(-server.pid);
    } catch {
      // Already gone.
    }
  };
  const deadline = Date.now() + 30_000;
  while (!(await fetch(`${base}/api/health`).then((response) => response.ok, () => false))) {
    if (server.exitCode !== null) throw new Error(`wrangler dev exited with code ${server.exitCode}`);
    if (Date.now() > deadline) {
      stop();
      throw new Error('the local Worker did not start within 30 seconds');
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return { base, stop };
}
