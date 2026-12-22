import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GenRankClient } from '../src/genrank/client.ts';
import { genrankFixture } from './fixtures/genrank.ts';
import { measured, outdated, snapshot as shipped } from '../src/genrank/snapshot.ts';
import { weekLabel } from '../src/genrank/links.ts';
import { layeredStore } from '../src/genrank/store.ts';
import { genrankNotice } from '../src/views/parts.ts';

const KEY = 'test-key-not-real';
const memory = () => {
  const map = new Map();
  return { map, get: async (key) => map.get(key) ?? null, put: async (key, value) => void map.set(key, value) };
};
const reply = (body, { status = 200, headers = {} } = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });

/** A client in live mode whose network is the function given, answering /runs from the fixture unless told otherwise. */
function live(answer, options = {}) {
  const requests = [];
  const client = new GenRankClient({
    apiKey: KEY,
    store: options.store ?? memory(),
    now: options.now,
    fetch: async (url, init) => {
      const path = url.replace('https://www.genrank.com/api/v2', '');
      requests.push({ path, url, headers: init.headers, redirect: init.redirect });
      if (path.startsWith('/runs') && !options.ownRuns) return reply(genrankFixture(path));
      return answer(path, init, requests);
    },
  });
  return { client, requests, asked: () => requests.filter(({ path }) => !path.startsWith('/runs')) };
}

describe('fixtures follow the official OpenAPI response schemas', () => {
  const { components } = JSON.parse(readFileSync(new URL('./fixtures/genrank-openapi-schemas.json', import.meta.url), 'utf8'));
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema({ $id: 'genrank', components });
  it.each([
    ['RunsResponse', '/runs?language=ko&weeks=4'],
    ['CategoriesResponse', '/categories?language=ko'],
    ['CategoryRankingsResponse', '/categories/products-electronics/rankings?language=ko&limit=20'],
    ['CategoryQuestionsResponse', '/categories/products-electronics/questions?language=ko&limit=20'],
    ['BulkResultsResponse', '/questions/results?language=ko&slugs=sample-electronics-best'],
    ['QuestionResultsResponse', '/questions/sample-electronics-best/results?language=ko'],
    ['EntityOverviewResponse', `/entities/${encodeURIComponent('앤커')}/overview?language=ko`],
    ['EntitySearchResponse', `/entities/search?language=ko&limit=5&q=${encodeURIComponent('앤커')}`],
  ])('%s', (name, path) => {
    const body = genrankFixture(path);
    expect(body).toBeDefined();
    const valid = ajv.validate(`genrank#/components/schemas/${name}`, body);
    expect(ajv.errors ?? []).toEqual([]);
    expect(valid).toBe(true);
  });
});

describe('GenRank client', () => {
  const path = '/categories/products-electronics/rankings?language=ko&limit=20';

  it('sends the key as a header only, never in the URL', async () => {
    const { client, requests } = live((asked) => reply(genrankFixture(asked)));
    const result = await client.rankings('products-electronics');
    expect(result).toMatchObject({ ok: true, origin: 'live', staleSince: null });
    for (const request of requests) {
      expect(request.headers.authorization).toBe(`Bearer ${KEY}`);
      expect(request.url).not.toContain(KEY);
    }
  });

  it('reads one edition once, then asks again when /runs reports a new week', async () => {
    const store = memory();
    let clock = Date.parse('2026-12-23T00:00:00Z');
    let week = '2026-12-20';
    const answer = (asked) => {
      const body = structuredClone(genrankFixture(asked));
      if (asked.startsWith('/runs')) body.runs = body.runs.map((run, at) => (at === 0 ? { ...run, week_start: week } : run));
      return reply(body);
    };
    const visit = () => live(answer, { store, ownRuns: true, now: () => clock });
    const first = visit();
    await first.client.rankings('products-electronics');
    const second = visit();
    expect(await second.client.rankings('products-electronics')).toMatchObject({ ok: true, origin: 'cache' });
    expect(second.requests).toEqual([]);
    clock += 7 * 86_400_000;
    week = '2026-12-27';
    const third = visit();
    expect(await third.client.rankings('products-electronics')).toMatchObject({ ok: true, origin: 'live' });
    expect(third.asked()).toHaveLength(1);
  });

  const entry = (extra = {}) => JSON.stringify({ week: '2026-12-13', etag: '"v1"', stale: null, savedAt: 0, movedTo: null, body: genrankFixture(path), ...extra });

  it('revalidates an old edition with its ETag and keeps the body on 304', async () => {
    const store = memory();
    store.map.set(`genrank:v1:${path}`, entry());
    const { client, asked } = live(() => reply(null, { status: 304 }), { store });
    expect(await client.rankings('products-electronics')).toMatchObject({ ok: true, origin: 'cache', staleSince: null, data: genrankFixture(path) });
    expect(asked()[0].headers['if-none-match']).toBe('"v1"');
    expect(JSON.parse(store.map.get(`genrank:v1:${path}`)).week).toBe('2026-12-20');
  });

  it('reports X-GenRank-Stale on screen and asks again after a minute', async () => {
    const store = memory();
    let clock = Date.parse('2026-12-23T00:00:00Z');
    const stale = (asked) => reply(genrankFixture(asked), { headers: { 'x-genrank-stale': '2026-12-21T03:00:00.000Z' } });
    const first = await live(stale, { store, now: () => clock }).client.rankings('products-electronics');
    expect(first.staleSince).toBe('2026-12-21T03:00:00.000Z');
    expect(String(genrankNotice(first))).toContain('2026-12-21 12:00 KST');
    clock += 61_000;
    const again = live((asked) => reply(genrankFixture(asked)), { store, now: () => clock });
    expect(await again.client.rankings('products-electronics')).toMatchObject({ origin: 'live', staleSince: null });
  });

  it('follows 301 for a merged brand by its id', async () => {
    const target = { id: 'b0000000-0000-4000-8000-000000000001', slug: 'new-name' };
    const { client, asked } = live((asked) =>
      asked.startsWith('/entities/old-name')
        ? reply({ error: 'merged', redirected_to: target }, { status: 301 })
        : reply(genrankFixture(`/entities/${encodeURIComponent('앤커')}/overview?language=ko`)),
    );
    const result = await client.entity('old-name');
    expect(result).toMatchObject({ ok: true, movedTo: target });
    expect(asked().map((request) => request.path)).toEqual(['/entities/old-name/overview?language=ko', `/entities/${target.id}/overview?language=ko`]);
    expect(asked()[0].redirect).toBe('manual');
  });

  it.each([
    [401, 'unauthorized'],
    [404, 'not_found'],
    [410, 'gone'],
    [429, 'rate_limited'],
    [503, 'unavailable'],
  ])('turns HTTP %i into %s with a message', async (status, problem) => {
    const { client } = live(() => reply({ error: 'x' }, { status, headers: { 'retry-after': '30' } }));
    const result = await client.entity('someone');
    expect(result).toEqual({ ok: false, problem, retryAfter: 30 });
    expect(String(genrankNotice(result))).toMatch(/<strong>.+<\/strong><p>.+<\/p>/);
  });

  it('asks about a retired brand once a week, not on every visit', async () => {
    const store = memory();
    const first = live(() => reply({ error: 'gone' }, { status: 410 }), { store });
    await first.client.entity('retired');
    const second = live(() => reply({ error: 'gone' }, { status: 410 }), { store });
    expect(await second.client.entity('retired')).toMatchObject({ ok: false, problem: 'gone' });
    expect(second.asked()).toEqual([]);
  });

  it('separates a slow answer from a broken connection', async () => {
    const slow = live(() => Promise.reject(new DOMException('late', 'TimeoutError')));
    expect(await slow.client.categories()).toMatchObject({ ok: false, problem: 'slow' });
    const broken = live(() => Promise.reject(new TypeError('network')));
    expect(await broken.client.categories()).toMatchObject({ ok: false, problem: 'unavailable' });
  });

  it('shows the last edition, marked with its age, when the API is down', async () => {
    const store = memory();
    store.map.set(`genrank:v1:${path}`, entry({ savedAt: Date.parse('2026-12-14T00:00:00Z') }));
    const { client } = live(() => reply({ error: 'x' }, { status: 503 }), { store });
    expect(await client.rankings('products-electronics')).toMatchObject({ ok: true, origin: 'cache', staleSince: '2026-12-14T00:00:00.000Z' });
  });

  describe('with the measurement shipped in the app', () => {
    const ranking = '/categories/products-electronics-power/rankings?language=ko&limit=20';
    const inWeek = Date.parse('2026-12-23T00:00:00Z');
    const snapshot = { read: measured, readAt: shipped.read_at, outdated };
    const offline = (now) => new GenRankClient({ store: memory(), snapshot, now: () => now, fetch: () => Promise.reject(new Error('network used')) });

    it('answers without a key and without the network', async () => {
      const client = offline(inWeek);
      expect(client.mode).toBe('snapshot');
      expect(await client.edition()).toEqual({ week: '2026-12-20', methodology: '7.2' });
      expect(await client.rankings('products-electronics-power')).toMatchObject({ ok: true, origin: 'snapshot', staleSince: null, data: shipped.bodies[ranking] });
      expect(await client.rankings('products-unread')).toMatchObject({ ok: false, problem: 'no_key' });
    });

    it('says how old it is once the next edition opens', async () => {
      const lastMinute = Date.parse('2026-12-26T14:59:00Z');
      expect(await offline(lastMinute).rankings('products-electronics-power')).toMatchObject({ staleSince: null });
      expect(await offline(lastMinute + 60_000).rankings('products-electronics-power')).toMatchObject({ staleSince: shipped.read_at });
    });

    it('stands in when the live API fails, and gives way when it answers', async () => {
      const store = memory();
      const client = (fetch) => new GenRankClient({ apiKey: KEY, store, snapshot, now: () => inWeek, fetch });
      expect(await client(async () => reply({ error: 'x' }, { status: 503 })).rankings('products-electronics-power')).toMatchObject({ ok: true, origin: 'snapshot' });
      const answered = client(async (url) => reply(url.includes('/runs') ? genrankFixture('/runs?language=ko&weeks=4') : { fresh: true }));
      expect(await answered.rankings('products-electronics-power')).toMatchObject({ ok: true, origin: 'live', data: { fresh: true } });
    });
  });

  it('never touches the network without a key', async () => {
    const client = new GenRankClient({ store: memory(), fetch: () => Promise.reject(new Error('network used')) });
    expect(client.mode).toBe('off');
    expect(await client.categories()).toMatchObject({ ok: false, problem: 'no_key' });
  });
});

it('shares one KV read across data centres and answers repeats from the edge', async () => {
  const kvReads = [];
  const kv = { get: async (key) => (kvReads.push(key), 'shared'), put: async () => {} };
  const edge = new Map();
  const cache = { match: async (request) => edge.get(request.url)?.clone(), put: async (request, response) => void edge.set(request.url, response) };
  const store = layeredStore(kv, cache);
  expect(await store.get('a')).toBe('shared');
  expect(await store.get('a')).toBe('shared');
  expect(kvReads).toEqual(['a']);
});

it('labels weeks the way GenRank does', () => {
  expect(weekLabel('2026-12-20')).toBe('2026-52주 (2026-12-20)');
  expect(weekLabel('2026-12-27')).toBe('2026-53주 (2026-12-27)');
  expect(weekLabel('2027-01-03')).toBe('2027-01주 (2027-01-03)');
});
