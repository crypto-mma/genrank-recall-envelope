#!/usr/bin/env node
// Starts the local Worker, checks every kind of page at phone and desktop width, and saves the README screenshots.
// Fails on sideways scroll, on any console or page error, and on the main flows not working.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startWorker } from './local_worker.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VIEWS = [
  { name: 'mobile-home', width: 375, height: 812 },
  { name: 'desktop-home', width: 1280, height: 800 },
];
const PATHS = ['/', '/?q=A1642', '/recall/kats-10021263?model=A1642', '/brand/anker?model=A1642', '/category/products-electronics-power',
  '/category/products-baby-strollers', '/category/appliances', '/question/power-banks-ko', '/question/lightweight-strollers-travel-ko',
  '/check?preset=stroller', '/check?preset=suv', '/box', '/week/2026-52', '/brand/winix'];
const STROLLERS = '/question/lightweight-strollers-travel-ko';

const DETAILS = {
  '/recall/kats-10021263?model=A1642': 'recall-detail-desktop',
  '/question/lightweight-strollers-travel-ko': 'question-compare-desktop',
};
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Rows arrive with a short animation; pictures and positions wait for its end. */
const settled = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((each) => each.finished.catch(() => null))));
const shoot = (page, name, options = {}) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), ...options });

// With --base=https://... the same checks run against a deployed site, and its screenshots stay out of the repository.
const given = process.argv.find((arg) => arg.startsWith('--base='))?.slice(7).replace(/\/$/, '');
const { base: BASE, stop } = given ? { base: given, stop: () => {} } : await startWorker(8791, 9331);
const SHOTS = path.join(ROOT, ...(given ? ['artifacts', 'live'] : ['docs', 'screenshots']));
const failures = [];
try {
  const browser = await chromium.launch();
  await Promise.all(VIEWS.map(async (view) => {
    const context = await browser.newContext({ viewport: view, deviceScaleFactor: 2, locale: 'ko-KR', permissions: ['clipboard-read', 'clipboard-write'] });
    let errors = 0;
    const open = async () => {
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const report = (kind, text) => {
        errors++;
        failures.push(`${view.name} ${page.url()} ${kind}: ${text}`);
      };
      page.on('console', (message) => message.type() === 'error' && report('console', message.text()));
      page.on('response', (response) => response.status() >= 400 && report('http', `${response.status()} ${response.url()}`));
      page.on('pageerror', (error) => report('page', error.message));
      return page;
    };
    const check = (name, passed) => passed || failures.push(`${view.name}: ${name}`);

    // The pages do not depend on each other, so three tabs share the list.
    let widest = 0;
    const waiting = [...PATHS];
    const sweep = async () => {
      const page = await open();
      for (let target = waiting.shift(); target; target = waiting.shift()) {
        await page.goto(BASE + target, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        const closed = await sideways(page);
        // Folded parts have to fit as well once they are opened.
        if (target === '/') await firstScreen(page);
        if (view.width === 1280 && DETAILS[target]) {
          // Tall enough to reach the part each page is about.
          await shoot(page, DETAILS[target], { fullPage: true, clip: { x: 0, y: 0, width: 1280, height: 1160 } });
        }
        await page.evaluate(() => document.querySelectorAll('details').forEach((each) => (each.open = true)));
        const overflow = Math.max(closed, await sideways(page));
        widest = Math.max(widest, overflow);
        if (overflow > 0) failures.push(`${view.name} ${target}: ${overflow}px sideways overflow`);
      }
      await page.close();
    };
    const firstScreen = async (page) => {
      await settled(page);
      await shoot(page, view.name);
      const inView = (selector) => page.locator(selector).first().evaluate((node) => {
        const { top, bottom, height } = node.getBoundingClientRect();
        return height > 0 && top >= 0 && bottom <= innerHeight;
      });
      for (const [what, selector] of [['the paste field', '#answer'], ['the button', '[data-check-form] .button-ink'], ['a real answer to try', '[data-preset=stroller]'], ['the red stamp', '.checked .stamp-same']]) {
        check(`${what} is on the first screen`, await inView(selector));
      }
      check('everything folded starts closed', await page.locator('details[open]').count() === 0);
    };

    /** What a shopper does, in order, in one tab. */
    const shop = async () => {
      const page = await open();
      // The two ways to check swap in place.
      await page.goto(`${BASE}/`, { waitUntil: 'load' });
      await page.click('[data-tab=number]');
      check('the number tab shows its own form only', await page.isVisible('#q') && !(await page.isVisible('#answer')));
      await page.keyboard.press('ArrowLeft');
      check('arrow keys move between the tabs', await page.isVisible('#answer') && !(await page.isVisible('#q')));

      // One tap on a real answer checks it in place.
      await Promise.all([page.waitForResponse(/check-answer\?preset=stroller/), page.click('[data-preset=stroller]')]);
      await page.waitForFunction(() => document.querySelector('#answer').value.includes('부가부'));
      await page.locator('[data-check-result]:not([aria-busy]) .tx-row').first().waitFor();
      await settled(page);
      const rows = page.locator('.checked .tx-row');
      const pillOf = (name) => rows.filter({ hasText: name }).locator('summary .ink').textContent();
      const pills = [await pillOf('스토케 요요3'), await pillOf('부가부 버터플라이'), await pillOf('잉글레시나 퀴드3')];
      check(`the pills are ${pills}`, pills.join() === '일치 1건,다른 제품 1건,공표 없음');
      await rows.first().locator('summary').click();
      check('a row opens on the notice', await rows.first().locator('.record-link').isVisible());
      const link = await page.locator('.send [data-copy-text]').getAttribute('data-copy-text');
      await page.click('.send [data-copy-text]');
      check('the envelope link is copied', (await page.evaluate(() => navigator.clipboard.readText())) === link && link.includes('/box?b='));
      const envelope = await context.request.get(BASE + new URL(link).pathname + new URL(link).search);
      check('the copied envelope opens with the same names', /스토케 요요3[\s\S]*부가부 버터플라이/.test(await envelope.text()));
      const calendar = await context.request.get(BASE + (await page.locator('.send a[href^="/box.ics"]').getAttribute('href')));
      check('the envelope has a weekly reminder', (await calendar.text()).includes('RRULE:FREQ=WEEKLY;BYDAY=MO'));
      const feed = await context.request.get(BASE + (await page.locator('.send a[href^="/feed.xml"]').getAttribute('href')));
      check('the envelope has a weekly feed', (await feed.text()).includes('<item>'));
      const [saved] = await Promise.all([page.waitForEvent('download'), page.click('.send [data-stamp-card]')]);
      const png = await readFile(await saved.path());
      check('the stamp card is saved as a 1080x1350 PNG', saved.suggestedFilename() === 'recall-envelope.png' && png.subarray(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 1080 && png.readUInt32BE(20) === 1350);
      if (view.width === 375) {
        await writeFile(path.join(SHOTS, 'stamp-card.png'), png);
        await rows.first().locator('summary').click();
        await page.locator('[data-check-result]').evaluate((node) => scrollTo({ top: node.getBoundingClientRect().top + scrollY - 12, behavior: 'instant' }));
        await page.locator('.send [data-copy-text]:not([data-done])').waitFor();
        await page.locator('.send [data-stamp-card]:not([data-done])').waitFor();
        await shoot(page, 'mobile-result');
        await rows.first().locator('summary').click();
      }
      if (view.width === 1280) {
        await page.evaluate(() => scrollTo(0, 0));
        await shoot(page, 'ai-paste-desktop', { fullPage: true, clip: { x: 0, y: 0, width: 1280, height: 1200 } });
      }
      check('names link to GenRank', await page.locator('.checked a[href*="genrank.com/"]').count() >= 3);
      await rows.first().locator('[data-copy-text]').click();
      await rows.first().locator('[data-copy-text][data-done]').waitFor();
      check('the secondhand line says it is no guarantee', (await page.evaluate(() => navigator.clipboard.readText())).includes('안전 보증 아님'));
      await page.click('#evidence-drawer > summary');
      check('the evidence opens', await page.locator('#evidence-drawer table').first().isVisible());
      await page.click('[data-open=sources-drawer]');
      check('the header opens the sources', await page.locator('#sources-drawer table').isVisible());

      // On a phone each answer carries its own notices; on a desktop they stand in the column beside the answers.
      await page.goto(BASE + STROLLERS, { waitUntil: 'load' });
      const under = await page.locator('.under-answer').evaluateAll((items) => items.filter((item) => item.checkVisibility()).length);
      check(`${under} answers carry their own notices`, view.width < 900 ? under >= 5 : under === 0);

      await page.goto(`${BASE}/box`, { waitUntil: 'load' });
      await page.click('[data-box-empty] a');
      await page.locator('#weekly li').nth(4).waitFor();
      check('the weekly envelope says what changed', await page.locator('.moved').count() >= 1);
      if (view.width === 375) {
        await page.evaluate(() => document.fonts.ready);
        await page.locator('#weekly').evaluate((node) => scrollTo({ top: node.getBoundingClientRect().top + scrollY - 12, behavior: 'instant' }));
        await shoot(page, 'mobile-weekly');
      }
      for (const [where, target, selector] of [['an unknown number', '/?q=ZX-90817', '.results .empty'], ['an empty home box', '/box', '[data-box-empty] .empty']]) {
        await page.goto(BASE + target, { waitUntil: 'load' });
        check(`${where} says what to do next`, await page.isVisible(selector) && await page.locator(`${selector} .button`).count() >= 2);
      }
      await page.goto(`${BASE}/recall/kats-10021263`, { waitUntil: 'load' });
      await page.fill('#model', 'a1642');
      await page.click('.checker button[type=submit]');
      await page.locator('[data-verdict] .found').waitFor();
      check('the letter starts folded', !(await page.isVisible('#inquiry')));
      await page.click('[data-copy=inquiry]');
      await page.locator('[data-copy][data-done]', { hasText: '교환 문의 복사 완료' }).waitFor();
      check('copied inquiry carries the model', (await page.evaluate(() => navigator.clipboard.readText())).includes('제조번호: a1642'));
      await page.click('[data-keep]');
      await page.locator('[data-keep][data-done]').waitFor();
      await page.goto(`${BASE}/`, { waitUntil: 'load' });
      check('header counts the home box', (await page.locator('header [data-box-count]').textContent()) === '1');
      await page.locator('[data-box] .ink-same').waitFor();
      check('a filled home box is unfolded', await page.locator('[data-box] .ink-same').isVisible());
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('recall-envelope:box:v1')));
      check('home box keeps brand, model, category and week', kept.length === 1 && ['brand', 'model', 'category', 'checkedWeek'].every((key) => kept[0][key]));
      await page.click('[data-tab=number]');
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
      const boxCalendar = await context.request.get(BASE + address.replace('/box?', '/box.ics?'));
      check('the calendar holds a weekly reminder', (await boxCalendar.text()).includes('RRULE:FREQ=WEEKLY'));
      await page.close();
    };
    await Promise.all([sweep(), sweep(), sweep(), shop()]);
    console.log(`${view.name}: ${view.width}x${view.height}, ${PATHS.length} pages closed and unfolded, overflow ${widest}px, errors ${errors}`);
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
console.log(`saved mobile-home, mobile-result, stamp-card, mobile-weekly, desktop-home, ai-paste-desktop, recall-detail-desktop and question-compare-desktop in ${path.relative(ROOT, SHOTS)}`);
