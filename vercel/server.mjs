// The same app on Vercel: a web-standard fetch handler around respond(), with Vercel's caches in place of Cloudflare's.

import { readFile } from 'node:fs/promises';
import { getCache } from '@vercel/functions';
import { respond } from '../src/app.ts';

/** The one public address. Canonical links use it even when a deployment is opened under another host name. */
export const PUBLIC_ORIGIN = 'https://recall-envelope.vercel.app';
/** Six hours fresh for every visitor, then served once more while a new copy is made. */
export const SHARED = 'public, s-maxage=21600, stale-while-revalidate=86400';

// Existing cards are served as static files before this runs, so only the fallback cards are read here.
const ASSETS = {
  fetch: ({ url }) =>
    readFile(new URL(`../public${new URL(url).pathname}`, import.meta.url)).then((body) => new Response(body), () => new Response('not found', { status: 404 })),
};

/** GenRank answers shared by all instances, so a cold start does not spend the daily quota again. */
const STORE = {
  get: async (key) => (await getCache().get(key)) ?? null,
  put: (key, value, { expirationTtl } = {}) => getCache().set(key, value, { ttl: expirationTtl }),
};

export default {
  async fetch(request) {
    const response = await respond(request, { ASSETS, STORE, PUBLIC_ORIGIN, GENRANK_API_KEY: process.env.GENRANK_API_KEY });
    // The app marks pages that show a problem no-store; those must not be shared.
    const cacheable = response.status === 200 && response.headers.get('cache-control')?.startsWith('public');
    if (cacheable) response.headers.set('cache-control', SHARED);
    return response;
  },
};
