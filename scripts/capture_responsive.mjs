#!/usr/bin/env node
// Starts the local Worker, checks every kind of page at phone and desktop width, and saves the README screenshots.
// Fails on sideways scroll, on any console or page error, and on the main flows not working.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startWorker } from './local_worker.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VIEWS = [
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'desktop-1280', width: 1280, height: 800 },
];
const PATHS = ['/', '/?q=A1642', '/recall/kats-10021263?model=A1642', '/brand/anker?model=A1642', '/category/products-electronics-power',
  '/category/products-baby-strollers', '/category/appliances', '/question/power-banks-ko', '/brand/winix'];

const DETAILS = {
  '/recall/kats-10021263?model=A1642': 'recall-detail-desktop',
  '/question/power-banks-ko': 'question-compare-desktop',
};
const shoot = (page, name, options = {}) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), ...options });

// With --base=https://... the same checks run against a deployed site, and its screenshots stay out of the repository.
const given = process.argv.find((arg) => arg.startsWith('--base='))?.slice(7).replace(/\/$/, '');
const { base: BASE, stop } = given ? { base: given, stop: () => {} } : await startWorker(8791, 9331);
const SHOTS = path.join(ROOT, ...(given ? ['artifacts', 'live'] : ['docs', 'screenshots']));
const failures = [];
try {
  const browser = await chromium.launch();
  await Promise.all(VIEWS.map(async (view) => {
    const context = await browser.newContext({ viewport: view, locale: 'ko-KR', permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    let errors = 0;
    const report = (kind, text) => {
      errors++;
      failures.push(`${view.name} ${page.url()} ${kind}: ${text}`);
    };
    page.on('console', (message) => message.type() === 'error' && report('console', message.text()));
    page.on('response', (response) => response.status() >= 400 && report('http', `${response.status()} ${response.url()}`));
    page.on('pageerror', (error) => report('page', error.message));
    const check = (name, passed) => passed || failures.push(`${view.name}: ${name}`);

    let widest = 0;
    let presets = 0;
    for (const target of PATHS) {
      await page.goto(BASE + target, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      widest = Math.max(widest, overflow);
      if (overflow > 0) failures.push(`${view.name} ${target}: ${overflow}px sideways overflow`);
      if (target === '/') {
        await shoot(page, view.name);
        presets = await page.locator('.presets li').evaluateAll((items) => items.filter((item) => item.getBoundingClientRect().bottom <= innerHeight).length);
        check(`only ${presets} presets fit the first screen`, presets >= (view.width === 375 ? 3 : 2));
        const seal = await page.locator('.seal').boundingBox();
        check('the red seal is on the first screen', seal && seal.y >= 0 && seal.y + seal.height <= view.height);
      }
      if (view.width === 1280 && DETAILS[target]) {
        // Tall enough to reach the part each page is about.
        await shoot(page, DETAILS[target], { fullPage: true, clip: { x: 0, y: 0, width: 1280, height: 1160 } });
      }
    }

    await page.goto(`${BASE}/recall/kats-10021263`, { waitUntil: 'load' });
    await page.fill('#model', 'a1642');
    await page.click('.checker button[type=submit]');
    await page.locator('[data-verdict] .found').waitFor();
    await page.click('[data-copy=inquiry]');
    await page.locator('[data-copy][data-done]').waitFor();
    check('copied inquiry carries the model', (await page.evaluate(() => navigator.clipboard.readText())).includes('제조번호: a1642'));
    await page.click('[data-keep]');
    await page.locator('[data-keep][data-done]').waitFor();
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    check('header counts the home box', (await page.locator('[data-box-count]').textContent()).includes('(1)'));
    await page.locator('[data-box] .found').waitFor();
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('recall-envelope:box:v1')));
    check('home box keeps brand, model, category and week', kept.length === 1 && ['brand', 'model', 'category', 'checkedWeek'].every((key) => kept[0][key]));
    await page.click('[data-scan=q]');
    await page.locator('[data-scanner-message]', { hasText: '직접 입력' }).waitFor();
    await page.click('[data-scanner-close]');
    // Playwright throws, and so fails the run, if focus does not come back to the search field.
    await page.waitForFunction(() => document.activeElement?.id === 'q', null, { timeout: 2000 });

    console.log(`${view.name}: ${view.width}x${view.height}, ${PATHS.length} pages, overflow ${widest}px, errors ${errors}, presets on the first screen ${presets}`);
    await context.close();
  }));
  await browser.close();
} catch (error) {
  failures.push(String(error));
} finally {
  stop();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`saved mobile-375, desktop-1280, recall-detail-desktop and question-compare-desktop in ${path.relative(ROOT, SHOTS)}`);
