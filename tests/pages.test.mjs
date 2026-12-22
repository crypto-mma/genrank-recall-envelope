import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '../scripts/render.mjs';
import { DISCLAIMER } from '../src/views/parts.ts';

const HEADLINE = '결제 전, AI가 추천한 브랜드의 정부 리콜·회수 기록을 10초 만에 대조하세요.';
const PAGES = [
  '/',
  '/category/appliances',
  '/category/products-electronics',
  '/brand/anker',
  '/brand/winix',
  '/question/sample-electronics-best',
  '/recall/kats-10021263',
  '/recall/kats-10022122',
];
const tag = (html, pattern) => html.match(pattern)?.[1] ?? '';

// Any page that reaches for the network fails here instead of quietly succeeding.
beforeEach(() => void vi.stubGlobal('fetch', () => Promise.reject(new Error('network used'))));
afterEach(() => vi.unstubAllGlobals());

describe.each(['fixture', 'off'])('server-rendered pages, GenRank %s', (mode) => {
  const seen = new Map();
  beforeAll(async () => {
    for (const path of PAGES) seen.set(path, await render(path, mode));
  });

  it('gives every page its own title, description, canonical and image', () => {
    const titles = new Set();
    const descriptions = new Set();
    for (const [path, { text }] of seen) {
      const title = tag(text, /<title>([^<]+)<\/title>/);
      const description = tag(text, /<meta name="description" content="([^"]+)"/);
      expect(title, path).not.toBe('');
      expect(description, path).not.toBe('');
      expect(tag(text, /<link rel="canonical" href="([^"]+)"/), path).toBe(`https://recall.example${path}`);
      expect(tag(text, /<meta property="og:image" content="([^"]+)"/), path).toMatch(/^https:\/\/recall\.example\/og\/.+\.svg$/);
      if (mode === 'fixture') {
        titles.add(title);
        descriptions.add(description);
      }
    }
    if (mode === 'fixture') {
      expect(titles.size).toBe(PAGES.length);
      expect(descriptions.size).toBe(PAGES.length);
    }
  });

  it('shows the disclaimer inside the page body and blocks no crawler', () => {
    for (const [path, { text, headers }] of seen) {
      expect(tag(text, /<main id="main">([\s\S]+)<\/main>/), path).toMatch(path.includes('products') || path.startsWith('/question') ? (mode === 'off' ? /./ : DISCLAIMER) : DISCLAIMER);
      expect(text, path).not.toMatch(/noindex/i);
      expect(headers.get('x-robots-tag'), path).toBeNull();
    }
  });
});

describe('what a shopper can do', () => {
  it('home leads with the headline, search, scan, real presets and the home box', async () => {
    const { status, text } = await render('/');
    expect(status).toBe(200);
    expect(text).toContain(`<h1>${HEADLINE}</h1>`);
    expect(text).toMatch(/<input id="q" name="q"/);
    expect(text).toContain('data-scan="q"');
    expect(text).toContain('data-box-form');
    expect(text.match(/class="preset-say"/g).length).toBeGreaterThanOrEqual(3);
  });

  it('home search answers without script', async () => {
    const { text } = await render('/?q=A1642');
    expect(text).toContain('/recall/kats-10021263');
    expect((await render('/?q=%3Cscript%3Ealert(1)%3C/script%3E')).text).not.toContain('<script>alert');
  });

  it.each(['/recall/kats-10021263?model=A1642', '/brand/anker?model=A1642'])('%s answers in the first HTML and offers the next step', async (path) => {
    const { text } = await render(path);
    expect(text).toContain('일치해요');
    expect(text).toContain('data-checker');
    expect(text).toContain('data-copy="inquiry"');
    expect(text).toContain('교환·환불');
    expect(text).toContain('https://www.safetykorea.kr/recall/');
    expect(text).toContain('data-keep');
  });

  it.each(['/brand/anker', '/recall/kats-10021263', '/category/products-electronics'])('%s lists same-category brands without notices', async (path) => {
    const { text } = await render(path);
    const list = tag(text, /<ul class="alternatives">([\s\S]+?)<\/ul>/);
    expect(list).toContain('공표 0건');
    expect(list).toContain('필립스');
    expect(list).not.toContain('벨킨');
  });

  it('every GenRank link sits beside its week', async () => {
    for (const path of ['/', '/category/products-electronics', '/question/sample-electronics-best', '/brand/anker']) {
      const { text } = await render(path);
      const sources = [...text.matchAll(/<span class="source">([\s\S]*?<\/span>)<\/span>/g)];
      expect(sources.length, path).toBeGreaterThan(0);
      for (const [, source] of sources) {
        expect(source).toMatch(/href="https:\/\/www\.genrank\.com\/ko-kr\/[ceq]\/[^"]+"/);
        expect(source).toMatch(/2026-52주 \(2026-12-20\)/);
      }
    }
  });

  it('says samples are samples, and only then', async () => {
    expect((await render('/')).text).toContain('예시 화면');
    const off = (await render('/', 'off')).text;
    expect(off).not.toContain('예시 화면');
    expect(off).toContain('GenRank 순위를 아직 연결하지 않았어요');
  });

  it('answers unknown addresses with 404 and a way back', async () => {
    for (const path of ['/nope', '/recall/none', '/brand/zzzzzz', '/category/nope']) {
      const { status, text } = await render(path);
      expect(status, path).toBe(404);
      expect(text, path).toContain('href="/"');
    }
  });
});

describe('crawlers and machines', () => {
  it('robots.txt allows everything and names the sitemap', async () => {
    const { text } = await render('/robots.txt');
    expect(text).toBe('User-agent: *\nAllow: /\n\nSitemap: https://recall.example/sitemap.xml\n');
  });

  it('sitemap lists every notice and pages that answer 200', async () => {
    const { text, index } = await render('/sitemap.xml');
    const urls = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url));
    expect(new Set(urls.map(String)).size).toBe(urls.length);
    expect(urls.length).toBeLessThan(50_000);
    expect(urls.filter((url) => url.pathname.startsWith('/recall/')).length).toBe(index.snapshot.records.length);
    for (const url of urls.filter((_, at) => at < 30 || at % 400 === 0)) {
      expect((await render(url.pathname)).status, url.pathname).toBe(200);
    }
  });

  it('draws an image for each kind of page', async () => {
    for (const path of ['/og/page/home.svg', '/og/recall/kats-10021263.svg', '/og/brand/anker.svg', '/og/category/baby.svg', '/og/question/sample-electronics-best.svg']) {
      const { headers, text } = await render(path);
      expect(headers.get('content-type'), path).toContain('image/svg+xml');
      expect(text, path).toMatch(/^<svg[\s\S]+<\/svg>\s*$/);
    }
  });

  it('answers the JSON routes', async () => {
    const get = async (path, mode) => JSON.parse((await render(path, mode)).text);
    expect(await get('/api/health')).toMatchObject({ ok: true });
    expect(await get('/api/runs')).toMatchObject({ mode: 'fixture', week_start: '2026-12-20' });
    expect(await get('/api/runs', 'off')).toMatchObject({ mode: 'off', problem: 'no_key' });
    expect(await get('/api/diagnose')).toMatchObject({ genrank: { reachable: true }, kv: false });
    const hit = await get(`/api/check-model?brand=${encodeURIComponent('앤커')}&model=A1642`);
    expect(hit).toMatchObject({ verdict: 'exact', brand_slug: 'anker' });
    expect(hit.hits.map(({ id }) => id)).toContain('kats-10021263');
    expect((await render('/api/check-model')).status).toBe(400);
  });
});
