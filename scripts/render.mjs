// Renders a route by calling the app in Node, for scripts and tests that need the real HTML.

import { readFile } from 'node:fs/promises';
import { respond } from '../src/app.ts';
import { loadRecalls } from '../src/data.ts';
import { genrankFixture } from '../tests/fixtures/genrank.ts';

const ASSETS = {
  fetch: async ({ url }) => {
    const file = new URL(`../public${new URL(url).pathname}`, import.meta.url);
    return readFile(file).then((body) => new Response(body), () => new Response('not found', { status: 404 }));
  },
};

/** mode 'measured' is what ships without a key; 'fixture' puts in the test stand-ins. */
export async function render(target, mode = 'measured', init = {}) {
  const response = await respond(new Request(`https://recall.example${target}`, init), { ASSETS }, mode === 'fixture' ? genrankFixture : undefined);
  const bytes = Buffer.from(await response.arrayBuffer());
  return { status: response.status, headers: response.headers, bytes, text: bytes.toString('utf8'), index: await loadRecalls(undefined) };
}
