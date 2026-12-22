// Renders a route by calling the Worker's own fetch handler in Node, for scripts that need the real HTML.

import worker from '../src/index.ts';
import { loadRecalls } from '../src/data.ts';

const ASSETS = { fetch: async () => new Response('not found', { status: 404 }) };

export async function render(target, mode = 'fixture') {
  const env = { ASSETS, ...(mode === 'fixture' ? { GENRANK_FIXTURE_MODE: '1' } : {}) };
  const response = await worker.fetch(new Request(`https://recall.example${target}`), env);
  return { status: response.status, headers: response.headers, text: await response.text(), index: await loadRecalls(undefined) };
}
