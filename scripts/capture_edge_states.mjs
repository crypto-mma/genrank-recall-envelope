#!/usr/bin/env node
// Draws docs/screenshots/edge-states.png: the real app with nothing found, with an empty box, with numbers it could not refresh, and with GenRank not answering.
// The failures are made here, by handing the app a connection that breaks; the pages it then shows are its own.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { respond } from '../src/app.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://recall.example';
const PHONE = { width: 390, height: 760 };
const TYPES = { css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png' };
const shipped = JSON.parse(await readFile(path.join(ROOT, 'data', 'genrank-snapshot.json'), 'utf8'));
/** The evening these numbers came out; the app has failed to read anything newer since. */
const SAVED_AT = Date.parse('2026-12-20T09:00:00Z');

const file = (url) => readFile(path.join(ROOT, 'public', new URL(url).pathname));
const ASSETS = { fetch: ({ url }) => file(url).then((body) => new Response(body), () => new Response('', { status: 404 })) };
const nothingKept = { get: async () => null, put: async () => {} };
/** Everything was read before and nothing since. */
const readBefore = {
  get: async (key) => {
    const body = shipped.bodies[key.replace('genrank:v1:', '')];
    return body ? JSON.stringify({ week: '2026-12-13', etag: null, stale: null, savedAt: SAVED_AT, movedTo: null, body }) : null;
  },
  put: async () => {},
};
const STATES = [
  { title: '빈 결과', about: '없는 번호를 찾았을 때', target: '/?q=ZX-90817', env: {}, show: '.results' },
  { title: '빈 보관함', about: '아직 넣은 제품이 없을 때', target: '/box', env: {}, show: '#box' },
  { title: '지난 측정값', about: '새 측정값을 읽지 못해 저장본을 쓸 때', target: '/category/products-baby-strollers', env: { GENRANK_API_KEY: 'none', STORE: readBefore }, show: '.notice', status: 200 },
  { title: '느린 응답·API 오류', about: 'GenRank가 6초 안에 답하지 않을 때', target: '/category/products-home-lighting', env: { GENRANK_API_KEY: 'none', STORE: nothingKept }, show: '.notice', status: 503 },
];

globalThis.fetch = async () => {
  throw new DOMException('no answer', 'TimeoutError');
};
const browser = await chromium.launch();
try {
  const shots = await Promise.all(STATES.map(async ({ target, env, show, status = 200 }) => {
    const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, locale: 'ko-KR' });
    await context.route(`${ORIGIN}/**`, async (route) => {
      const url = route.request().url();
      const type = TYPES[new URL(url).pathname.split('.').at(-1)];
      if (type) return route.fulfill({ body: await file(url), contentType: type });
      const response = await respond(new Request(url), { ASSETS, ...env });
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    });
    const page = await context.newPage();
    const response = await page.goto(ORIGIN + target, { waitUntil: 'load' });
    if (response.status() !== status) throw new Error(`${target} answered ${response.status()}`);
    await page.evaluate(() => document.fonts.ready);
    const box = await page.locator(show).first().boundingBox();
    if (!box) throw new Error(`${target} shows no ${show}`);
    // A stale or missing measurement is told in its own box, clear of the card above it.
    const gap = await page.locator(show).first().evaluate((node) => {
      const above = node.previousElementSibling;
      return above ? node.getBoundingClientRect().top - above.getBoundingClientRect().bottom : null;
    });
    if (show === '.notice' && gap !== null && gap < 16) throw new Error(`${target}: the notice sits ${gap}px under the part above it`);
    await page.evaluate((top) => scrollTo(0, top), Math.max(0, box.y + box.height + 60 - PHONE.height));
    const shot = (await page.screenshot()).toString('base64');
    await context.close();
    return shot;
  }));
  const page = await browser.newPage({ viewport: { width: 1700, height: 880 } });
  await page.setContent(`<!doctype html><html lang="ko"><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"><style>
    body{margin:0;padding:24px 20px;display:flex;gap:20px;background:#F2F4F6;color:#191F28;font-family:"Pretendard Variable",sans-serif}
    figure{margin:0;width:400px}figcaption{height:64px;font-size:16px;line-height:1.5;color:#4E5968}strong{display:block;font-size:20px;color:#191F28}
    img{display:block;width:398px;border:1px solid #E5E8EB;border-radius:24px}
  </style>${STATES.map(({ title, about }, at) => `<figure><figcaption><strong>${title}</strong>${about}</figcaption><img src="data:image/png;base64,${shots[at]}"></figure>`).join('')}</html>`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(ROOT, 'docs', 'screenshots', 'edge-states.png'), fullPage: true });
  console.log(`saved edge-states: ${STATES.map(({ title }) => title).join(', ')}`);
} finally {
  await browser.close();
}
