import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '../scripts/render.mjs';
import { ogFallback } from '../src/og.ts';
import { PRESETS } from '../src/views/home.ts';
import { DISCLAIMER } from '../src/views/parts.ts';

/** Width and height from a PNG header, or null when the bytes are not a PNG. */
const pngSize = (bytes) => (bytes.subarray(1, 4).toString() === 'PNG' ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : null);
const MEASURED = '/category/products-electronics-power';
const SAMPLES = '/category/products-electronics';
const HEADLINE = 'AI가 추천한 물건, 정부 리콜·회수 공표와 대조하세요';
const COMMON = [
  '/',
  '/category/appliances',
  '/category/products-baby-strollers',
  '/brand/anker',
  '/brand/winix',
  '/recall/kats-10021263',
  '/recall/kats-10022122',
  '/check',
  '/box',
  '/week/2026-52',
];
const PAGES = {
  fixture: [...COMMON, '/question/sample-electronics-best'],
  measured: [...COMMON, MEASURED, '/question/power-banks-ko'],
};
const tag = (html, pattern) => html.match(pattern)?.[1] ?? '';

// Any page that reaches for the network fails here instead of quietly succeeding.
beforeEach(() => void vi.stubGlobal('fetch', () => Promise.reject(new Error('network used'))));
afterEach(() => vi.unstubAllGlobals());

describe.each(['fixture', 'measured'])('server-rendered pages, GenRank %s', (mode) => {
  const seen = new Map();
  beforeAll(async () => {
    for (const path of PAGES[mode]) seen.set(path, await render(path, mode));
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
      expect(tag(text, /<meta property="og:image" content="([^"]+)"/), path).toMatch(/^https:\/\/recall\.example\/og\/.+\.png$/);
      expect(text, path).toContain('<meta property="og:image:type" content="image/png">');
      expect(text, path).toContain('<meta property="og:image:width" content="1200">');
      expect(text, path).toContain('<meta property="og:image:height" content="630">');
      expect(tag(text, /<meta property="og:image:alt" content="([^"]+)"/), path).not.toBe('');
      expect(tag(text, /<meta name="twitter:card" content="([^"]+)"/), path).toBe('summary_large_image');
      expect(tag(text, /<meta name="twitter:title" content="([^"]+)"/), path).toBe(title);
      expect(tag(text, /<meta name="twitter:description" content="([^"]+)"/), path).toBe(description);
      expect(tag(text, /<meta name="twitter:image" content="([^"]+)"/), path).toBe(tag(text, /<meta property="og:image" content="([^"]+)"/));
      titles.add(title);
      descriptions.add(description);
    }
    expect(titles.size).toBe(PAGES[mode].length);
    expect(descriptions.size).toBe(PAGES[mode].length);
  });

  it('shows the disclaimer inside the page body and blocks no crawler', () => {
    for (const [path, { text, headers }] of seen) {
      if (path !== '/check') expect(tag(text, /<main id="main">([\s\S]+)<\/main>/), path).toContain(DISCLAIMER);
      expect(text, path).not.toMatch(/noindex/i);
      expect(headers.get('x-robots-tag'), path).toBeNull();
    }
  });

  it('names the GenRank source in one linked piece on every page', () => {
    for (const [path, { text }] of seen) {
      expect(tag(text, /<footer>([\s\S]+)<\/footer>/), path).toMatch(/<a href="https:\/\/www\.genrank\.com[^>]*>출처: GenRank\.com<\/a>/);
    }
  });
});

describe('what a shopper can do', () => {
  it('home leads with the headline, search, scan, real presets and the home box', async () => {
    const { status, text } = await render('/');
    expect(status).toBe(200);
    expect(tag(text, /<h1>([\s\S]+?)<\/h1>/).replace(/<[^>]+>/g, '')).toBe(HEADLINE);
    expect(text).toContain('<span class="whole">리콜·회수</span>');
    expect(text).toContain('소비기한 2026.12.25');
    expect(text).toContain('?model=2026-12-25');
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

  it.each([
    ['measured', '/brand/anker', '삼성'],
    ['measured', '/recall/kats-10021263', '삼성'],
    ['measured', MEASURED, '삼성'],
    ['fixture', '/brand/anker', '필립스'],
    ['fixture', SAMPLES, '필립스'],
  ])('%s %s lists same-category brands without notices', async (mode, path, clear) => {
    const { text } = await render(path, mode);
    const list = tag(text, /<ul class="alternatives">([\s\S]+?)<\/ul>/);
    expect(list).toContain('이 표에서 찾지 못함');
    expect(list).toContain(clear);
    expect(list).not.toContain('벨킨');
  });

  it('every GenRank link sits beside its week', async () => {
    for (const path of ['/', MEASURED, '/question/power-banks-ko', '/brand/anker']) {
      const { text } = await render(path);
      const sources = [...text.matchAll(/<span class="source">([\s\S]*?<\/span>)<\/span>/g)];
      expect(sources.length, path).toBeGreaterThan(0);
      for (const [, source] of sources) {
        expect(source).toMatch(/href="https:\/\/www\.genrank\.com\/ko-kr\/[ceq]\/[^"]+"/);
        expect(source).toMatch(/2026-52주 \(2026-12-20\)/);
      }
    }
  });

  it('says samples are samples, and never calls the measurement one', async () => {
    expect((await render('/', 'fixture')).text).toContain('예시 화면');
    for (const path of PAGES.measured) {
      const { text } = await render(path);
      expect(text, path).not.toContain('예시');
      expect(text, path).not.toContain('sample-');
    }
    expect((await render('/')).text).toContain('측정 방법 7.2판');
  });

  it('the measured category page counts what the published report counts', async () => {
    const report = JSON.parse(readFileSync(new URL('../bench/recall-match-report.json', import.meta.url), 'utf8'));
    const published = report.categories.find(({ key }) => key === 'products-electronics-power');
    const { text } = await render(MEASURED);
    expect(report.week_start).toBe('2026-12-20');
    const rows = tag(text, /<table class="ledger audit">([\s\S]+?)<\/table>/).split('<tr>').slice(2);
    expect(rows).toHaveLength(20);
    expect(rows.filter((row) => /ink-(?:same|brand)/.test(row))).toHaveLength(published.rows_of_matched_brands);
    expect(rows.filter((row) => row.includes('ink-same'))).toHaveLength(published.rows_naming_a_recalled_product);
    expect(text).toContain(`정부 공표가 있는 브랜드는 ${published.matched_brands}곳`);
  });

  it('names a brand once on its notice', async () => {
    const { text } = await render('/recall/kats-10022501');
    expect(text).toContain('<h1>Joolz Aer2 카시트 어댑터</h1>');
    expect(text).not.toContain('Joolz Joolz');
    expect((await render('/recall/kats-10021263')).text).toContain('<h1>앤커 보조배터리</h1>');
    expect((await render('/recall/kats-10020829')).text).toContain('<h1>스토케 요요3 (Stokke YoYo3) 유모차</h1>');
  });

  it('answers unknown addresses with 404 and a way back', async () => {
    for (const path of ['/nope', '/recall/none', '/brand/zzzzzz', '/category/nope', '/week/2027-01']) {
      const { status, text, headers } = await render(path);
      expect(status, path).toBe(404);
      expect(text, path).toContain('href="/"');
      expect(headers.get('x-robots-tag'), path).toBe('noindex');
      expect(text, path).toContain('<meta name="robots" content="noindex, nofollow">');
      expect(text, path).not.toContain('rel="canonical"');
    }
  });
});

describe('crawlers and machines', () => {
  it('gives listed pages of every kind their own title, description and share image', async () => {
    const { text } = await render('/sitemap.xml');
    const paths = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname);
    for (const kind of ['/brand/', '/category/', '/question/', '/recall/']) {
      const listed = paths.filter((path) => path.startsWith(kind));
      const sample = listed.filter((_, at) => at % Math.ceil(listed.length / 40) === 0);
      const heads = await Promise.all(sample.map(async (path) => (await render(path)).text));
      for (const pattern of [/<title>([^<]+)</, /<meta name="description" content="([^"]+)"/, /<meta property="og:image" content="([^"]+)"/]) {
        const values = heads.map((head) => tag(head, pattern));
        expect(values.every(Boolean), kind).toBe(true);
        expect(new Set(values).size, `${kind} ${pattern}`).toBe(sample.length);
      }
    }
  });

  it('gives the four example addresses their own title, description, image and full address', async () => {
    const examples = { '/brand/stokke': '/brand/stokke', '/category/strollers': '/category/products-baby-strollers', '/q/lightweight-strollers-travel-ko': '/question/lightweight-strollers-travel-ko', '/week/2026-52': '/week/2026-52' };
    const seen = [new Set(), new Set(), new Set()];
    for (const [path, full] of Object.entries(examples)) {
      const { status, text } = await render(path);
      expect(status, path).toBe(200);
      expect(tag(text, /<link rel="canonical" href="([^"]+)"/), path).toBe(`https://recall.example${full}`);
      const image = tag(text, /<meta property="og:image" content="([^"]+)"/);
      expect(pngSize((await render(new URL(image).pathname)).bytes), path).toEqual([1200, 630]);
      [tag(text, /<title>([^<]+)</), tag(text, /<meta name="description" content="([^"]+)"/), image].forEach((value, at) => seen[at].add(value));
    }
    for (const values of seen) expect(values.size).toBe(4);
    expect((await render('/category/nope')).status).toBe(404);
    expect((await render('/q/nope')).status).toBe(404);
  });

  it('links pages of every kind from the front page', async () => {
    const { text } = await render('/');
    const ways = tag(text, /<nav class="card ways"[^>]*>([\s\S]+?)<\/nav>/);
    const links = [...ways.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);
    for (const kind of ['/q/', '/category/', '/recall/', '/brand/', '/week/']) expect(links.some((href) => href.startsWith(kind)), kind).toBe(true);
    for (const href of links) expect((await render(href)).status, href).toBe(200);
  });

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

  it('every page, listed or missing, shares a real 1200x630 PNG', async () => {
    const { text, index } = await render('/sitemap.xml');
    const listed = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname);
    const oneOfEach = ['voluntary', 'mandatory', 'administrative'].map((type) => `/recall/${index.snapshot.records.find((record) => record.recall_type === type).id}`);
    const paths = [...PAGES.measured, ...PRESETS.map(({ id }) => `/recall/${id}`), ...oneOfEach, '/nope', ...listed.filter((_, at) => at < 40 || at % 200 === 0)];
    for (const path of new Set(paths)) {
      const image = new URL(tag((await render(path)).text, /<meta property="og:image" content="([^"]+)"/)).pathname;
      const { status, headers, bytes } = await render(image);
      expect(status, image).toBe(200);
      expect(headers.get('content-type'), image).toBe('image/png');
      expect(pngSize(bytes), image).toEqual([1200, 630]);
    }
  });

  it('gives a page without its own card one that matches its notice', async () => {
    const { index } = await render('/');
    expect(ogFallback(index, 'brand', 'winix')).toBe('/og/fallback/brand-clear.png');
    expect(ogFallback(index, 'brand', 'anker')).toBe('/og/fallback/brand-found.png');
    expect(ogFallback(index, 'recall', 'kats-10021263')).toBe('/og/fallback/recall-voluntary.png');
    expect((await render('/og/recall/none.png')).status).toBe(404);
  });

  it('answers the JSON routes', async () => {
    const get = async (path, mode) => JSON.parse((await render(path, mode)).text);
    expect(await get('/api/health')).toMatchObject({ ok: true });
    expect(await get('/api/runs')).toMatchObject({ mode: 'snapshot', week_start: '2026-12-20', methodology_version: '7.2' });
    expect(await get('/api/runs', 'fixture')).toMatchObject({ mode: 'fixture', week_start: '2026-12-20' });
    expect(await get('/api/diagnose')).toMatchObject({ genrank: { reachable: true }, kv: false });
    const hit = await get(`/api/check-model?brand=${encodeURIComponent('앤커')}&model=A1642`);
    expect(hit).toMatchObject({ verdict: 'exact', brand_slug: 'anker' });
    expect(hit.hits.map(({ id }) => id)).toContain('kats-10021263');
    expect((await render('/api/check-model')).status).toBe(400);
  });
});
