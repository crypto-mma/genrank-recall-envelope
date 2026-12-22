import type { Store } from './client.ts';

const EDGE_HOST = 'https://cache.recall-envelope.internal/';

/**
 * The Cache API answers repeat visits in the same data centre; KV shares one weekly read across all of them.
 * Either may be missing: without KV the Cache API still works alone.
 */
export function layeredStore(kv: KVNamespace | undefined, cache: Cache | undefined): Store {
  const at = (key: string) => new Request(EDGE_HOST + encodeURIComponent(key));
  const toEdge = async (key: string, value: string) => {
    // Short, so that a refresh written to KV by another data centre is picked up soon.
    await cache?.put(at(key), new Response(value, { headers: { 'cache-control': 'max-age=300' } }));
  };
  return {
    async get(key) {
      const near = await cache?.match(at(key));
      if (near) return near.text();
      const shared = (await kv?.get(key)) ?? null;
      if (shared !== null) await toEdge(key, shared);
      return shared;
    },
    async put(key, value, options) {
      await toEdge(key, value);
      await kv?.put(key, value, options);
    },
  };
}
