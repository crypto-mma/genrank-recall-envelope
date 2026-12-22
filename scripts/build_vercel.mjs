#!/usr/bin/env node
// Writes .vercel/output (Build Output API v3): public/ as static files, everything else to one function.

import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.vercel', 'output');
const FUNCTION = path.join(OUT, 'functions', 'app.func');

await rm(OUT, { recursive: true, force: true });
await mkdir(FUNCTION, { recursive: true });
await Promise.all([
  cp(path.join(ROOT, 'public'), path.join(OUT, 'static'), { recursive: true }),
  // Same places as in the repository, so vercel/server.mjs finds them by the same relative path.
  cp(path.join(ROOT, 'public', 'og', 'fallback'), path.join(FUNCTION, 'public', 'og', 'fallback'), { recursive: true }),
  build({
    entryPoints: [path.join(ROOT, 'vercel', 'server.mjs')],
    outfile: path.join(FUNCTION, 'vercel', 'server.mjs'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  }),
]);
const json = (file, value) => writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
await json(path.join(FUNCTION, '.vc-config.json'), {
  runtime: 'nodejs22.x', handler: 'vercel/server.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, regions: ['icn1'], maxDuration: 30,
});
await json(path.join(OUT, 'config.json'), {
  version: 3,
  routes: [
    { src: '/(?:og/.*|app\\.js|codes\\.js|styles\\.css|favicon\\.svg)', headers: { 'x-content-type-options': 'nosniff' }, continue: true },
    { src: '/og/.*', headers: { 'cache-control': 'public, max-age=86400' }, continue: true },
    { handle: 'filesystem' },
    { src: '/.*', dest: '/app' },
  ],
});
console.log('wrote .vercel/output');
