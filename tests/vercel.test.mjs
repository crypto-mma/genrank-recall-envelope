import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import server, { PUBLIC_ORIGIN, SHARED } from '../vercel/server.mjs';

const visit = (path, host = 'https://recall-envelope-abc123.vercel.app') => server.fetch(new Request(host + path));

describe('on Vercel', () => {
  beforeEach(() => {
    vi.stubEnv('GENRANK_API_KEY', '');
    vi.stubGlobal('fetch', () => Promise.reject(new Error('network used')));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(['/', '/category/products-baby-strollers', '/brand/anker', '/question/power-banks-ko', '/recall/kats-10021263', '/sitemap.xml', '/robots.txt', '/api/runs', '/api/check-model?model=A1642'])(
    '%s is shared by every visitor',
    async (path) => {
      const response = await visit(path);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe(SHARED);
    },
  );

  it.each(['/nope', '/api/diagnose', '/api/health', '/api/check-model'])('%s is never shared', async (path) => {
    expect((await visit(path)).headers.get('cache-control')).toBe('no-store');
  });

  it('names one public address whatever host was asked', async () => {
    const home = await (await visit('/')).text();
    expect(home).toContain(`<link rel="canonical" href="${PUBLIC_ORIGIN}/">`);
    expect(home).toContain(`<meta property="og:image" content="${PUBLIC_ORIGIN}/og/page/home.png">`);
    expect(await (await visit('/robots.txt')).text()).toContain(`Sitemap: ${PUBLIC_ORIGIN}/sitemap.xml`);
    for (const text of [home, await (await visit('/sitemap.xml')).text()]) expect(text).not.toContain('abc123');
  });

  it('draws on the fallback card when a page has none of its own', async () => {
    const response = await visit('/og/brand/winix.png');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
  });

  it('keeps GenRank answers between requests', async () => {
    vi.stubEnv('GENRANK_API_KEY', 'test-key-not-real');
    const asked = [];
    const runs = { meta: { methodology_version: '7.2' }, runs: [{ week_start: '2026-12-20', status: 'completed', scope: 'national' }] };
    vi.stubGlobal('fetch', async (url) => (asked.push(url), Response.json(runs)));
    for (let at = 0; at < 2; at++) expect(await (await visit('/api/runs')).json()).toMatchObject({ mode: 'live', week_start: '2026-12-20' });
    expect(asked).toHaveLength(1);
  });
});
