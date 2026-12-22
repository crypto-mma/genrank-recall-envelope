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
  '/category/products-baby-strollers', '/category/appliances', '/question/power-banks-ko', '/question/lightweight-strollers-travel-ko',
  '/check?preset=stroller', '/check?preset=suv', '/box', '/week/2026-52', '/brand/winix'];
const STROLLERS = '/question/lightweight-strollers-travel-ko';

const DETAILS = {
  '/recall/kats-10021263?model=A1642': 'recall-detail-desktop',
  '/question/lightweight-strollers-travel-ko': 'question-compare-desktop',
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
    page.setDefaultTimeout(10_000);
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
        presets = await page.locator('[data-preset]').evaluateAll((items) => items.filter((item) => item.getBoundingClientRect().bottom <= innerHeight).length);
        check(`only ${presets} real answers to try on the first screen`, presets >= 2);
        const card = await page.locator('.preview .stamp').boundingBox();
        check('the stamped answer starts on the first screen', card && card.y + card.height <= view.height);
        const seal = await page.locator('.seal').boundingBox();
        check('the red seal is on the first screen', seal && seal.y >= 0 && seal.y + seal.height <= view.height);
      }
      if (view.width === 1280 && DETAILS[target]) {
        // Tall enough to reach the part each page is about.
        await shoot(page, DETAILS[target], { fullPage: true, clip: { x: 0, y: 0, width: 1280, height: 1160 } });
      }
    }

    // One tap on a real answer stamps it in place.
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await page.click('[data-preset=stroller]');
    await page.locator('[data-check-result] .checked').waitFor();
    check('the pasted text is shown', (await page.inputValue('#answer')).includes('부가부'));
    const tones = await page.locator('.checked > .stamped .line-stamps').allTextContents();
    check(`stamps are ${tones}`, ['일치 1건', '다른 제품 1건', '미발견'].every((words) => tones.some((text) => text.includes(words))));
    check('names link to GenRank', await page.locator('.verdicts a[href*="genrank.com/"]').count() >= 3);
    if (view.width === 1280) {
      await page.evaluate(() => scrollTo(0, 0));
      await shoot(page, 'ai-paste-desktop', { fullPage: true, clip: { x: 0, y: 0, width: 1280, height: 1360 } });
    }
    await page.locator('.verdicts [data-copy-text]').first().click();
    await page.locator('.verdicts [data-copy-text][data-done]').waitFor();
    check('the secondhand line says it is no guarantee', (await page.evaluate(() => navigator.clipboard.readText())).includes('안전 보증 아님'));

    // On a phone each answer carries its own stamps; on a desktop they stand in the column beside the answers.
    await page.goto(BASE + STROLLERS, { waitUntil: 'load' });
    const under = await page.locator('.under-answer').evaluateAll((items) => items.filter((item) => item.checkVisibility()).length);
    check(`${under} answers carry their own stamps`, view.width < 900 ? under >= 5 : under === 0);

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
    await page.setInputFiles('[data-label-file]', { name: 'label.png', mimeType: 'image/png', buffer: await page.screenshot() });
    await page.fill('#label-text', '모델명 A1642');
    await page.locator('[data-label-codes] button', { hasText: 'A1642' }).waitFor();
    await page.click('[data-scanner-close]');
    // Playwright throws, and so fails the run, if focus does not come back to the search field.
    await page.waitForFunction(() => document.activeElement?.id === 'q', null, { timeout: 2000 });

    // The kept item travels in the address alone.
    const address = await page.locator('[data-box-share]').getAttribute('href');
    await page.goto(BASE + address, { waitUntil: 'load' });
    check('the shared box shows the match', /a1642.*일치/is.test(await page.locator('main').textContent()));
    const calendar = await context.request.get(BASE + address.replace('/box?', '/box.ics?'));
    check('the calendar holds a weekly reminder', (await calendar.text()).includes('RRULE:FREQ=WEEKLY'));

    console.log(`${view.name}: ${view.width}x${view.height}, ${PATHS.length} pages, overflow ${widest}px, errors ${errors}, real answers to try on the first screen ${presets}`);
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
console.log(`saved mobile-375, desktop-1280, ai-paste-desktop, recall-detail-desktop and question-compare-desktop in ${path.relative(ROOT, SHOTS)}`);
