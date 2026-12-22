// Renders a route by calling the Worker's own fetch handler in Node, for scripts that need the real HTML.

import { readFile } from 'node:fs/promises';
import worker from '../src/index.ts';
import { loadRecalls } from '../src/data.ts';

const ASSETS = {
  fetch: async ({ url }) => {
    const file = new URL(`../public${new URL(url).pathname}`, import.meta.url);
    return readFile(file).then((body) => new Response(body), () => new Response('not found', { status: 404 }));
  },
};

export async function render(target, mode = 'fixture') {
  const env = { ASSETS, ...(mode === 'fixture' ? { GENRANK_FIXTURE_MODE: '1' } : {}) };
  const response = await worker.fetch(new Request(`https://recall.example${target}`), env);
  const bytes = Buffer.from(await response.arrayBuffer());
  return { status: response.status, headers: response.headers, bytes, text: bytes.toString('utf8'), index: await loadRecalls(undefined) };
}
