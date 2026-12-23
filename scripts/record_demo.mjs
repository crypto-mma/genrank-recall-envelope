#!/usr/bin/env node
// Records the silent 38-second demo: artifacts/recall-envelope-demo-muted.mp4 (1920x1080, 30 fps, H.264, no audio stream).
//
//   node scripts/record_demo.mjs                      drives the deployed site
//   node scripts/record_demo.mjs --base=http://...    drives another address
//
// Three title scenes are drawn here; the two in between are the running app, tapped by this script.
// Every number in a title is read from data/snapshots/2026-52.json. Frames are drawn one by one, so motion is even
// and text is never blurred by video capture. Only waiting for the network is cut to a steady half second.

import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { icon } from '../src/views/parts.ts';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'artifacts');
const WORK = path.join(OUT, 'frames');
const FPS = 30;
const BASE = (process.argv.find((arg) => arg.startsWith('--base='))?.slice(7) ?? 'https://recall-envelope.vercel.app').replace(/\/$/, '');
const HOST = new URL(BASE).host;
const SECONDS = { hook: 4, app: 20, stat: 8, end: 6 };
/** Nothing is drawn in the lowest 96px, where players put their controls. */
const FLOOR = 1080 - 96;
/** The app window in the film: a phone-width page drawn 2.1875 times its size, under a bar with its address. */
const PAGE = { width: 640, height: 352, scale: 2.1875 };
const WINDOW = { left: 260, top: 162, width: 1400, bar: 52, height: 770 };
if (WINDOW.top + WINDOW.bar + WINDOW.height > FLOOR) throw new Error('the window reaches into the player controls');

const count = (value) => `${value.toLocaleString('ko-KR')}건`;
const week = JSON.parse(await readFile(path.join(ROOT, 'data', 'snapshots', '2026-52.json'), 'utf8'));
const { recommendation_questions: group, mandatory_notices: forced } = week;
const naming = group.naming_a_brand_with_notices;
const WEEK = '2026-52주';
/** Where what is on screen comes from, written on the window's bar. */
const ANSWER = `AI 답변 출처: GenRank.com ${WEEK}`;
const NOTICE = '공표 출처: 국가기술표준원';

const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const HEAD = `<!doctype html><html lang="ko"><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css">
<style>
@font-face { font-family: "JetBrains Mono"; font-weight: 600; src: url("https://cdn.jsdelivr.net/npm/@fontsource/jetbrains-mono@5.1.1/files/jetbrains-mono-latin-600-normal.woff2") format("woff2"); }
* { box-sizing: border-box; margin: 0; }
body { width: 1920px; height: 1080px; overflow: hidden; background: #F2F4F6; color: #191F28; font-family: "Pretendard Variable"; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; white-space: nowrap; }
[data-in] { position: absolute; }
.soft { color: #4E5968; }`;

const STROLLER = `<svg width="430" height="430" viewBox="0 0 120 120"><path d="M46 84 80 103M76 84 42 103" stroke="#8B95A1" stroke-width="5" stroke-linecap="round"/><path d="M86 55 99 27h9" fill="none" stroke="#6B7684" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M26 55h62l-6 22c-1.500 5.500-5 8-10.500 8H46c-6 0-9.500-2.800-12-8.500z" fill="#191F28"/><path d="M26 55A38 38 0 0 1 64 16v39z" fill="#4E5968"/><path d="M45 55c0-17 6-30 19-39" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2.500"/><path d="M64 55h22" stroke="#6B7684" stroke-width="5" stroke-linecap="round"/><g fill="#333D4B"><circle cx="40" cy="103" r="10"/><circle cx="83" cy="103" r="10"/></g><g fill="#E5E8EB"><circle cx="40" cy="103" r="4"/><circle cx="83" cy="103" r="4"/></g></svg>`;

/** Title scenes. data-in is the second a line arrives; data-from says how far it travels, in pixels. */
const TITLES = {
  hook: `${HEAD}
    h1 { left: 120px; font-size: 178px; line-height: 1.24; font-weight: 800; letter-spacing: -0.045em; }
  </style>
  <h1 data-in="0" style="top:236px">AI가 추천한 유모차,</h1>
  <h1 data-in="0.45" style="top:457px">사기 전에 잠깐.</h1>
  <p class="soft" data-in="1" style="left:130px;top:760px;font-size:36px;font-weight:600">AI 추천 답변 ${count(group.answers)}을 정부 공표와 대조했어요 · GenRank.com ${WEEK}</p>
  <div data-in="0.2" data-from="260,0" style="right:96px;top:520px">${STROLLER}</div></html>`,
  stat: `${HEAD} body { background: #fff; }</style>
  <p class="soft" data-in="0" style="left:120px;top:150px;font-size:56px;font-weight:700">공표 있는 브랜드를 추천한 AI 답변 ${count(naming.answers)} 중</p>
  <p data-in="0.7" style="left:116px;top:246px;font-size:132px;font-weight:800;letter-spacing:-0.045em">구체적 리콜 경고</p>
  <p data-in="1.3" data-from="0,90" style="left:100px;top:392px;font-size:430px;line-height:1;font-weight:800;letter-spacing:-0.04em">${count(naming.warned)}</p>
  <p data-in="2.2" style="left:120px;top:852px;font-size:40px;font-weight:600">전체 추천 ${count(group.answers)} 분석 · 강제 회수 ${count(forced.all)} 중 AI 상위권 ${count(forced.of_ranked_brands)}</p>
  <p class="soft" data-in="2.2" style="left:120px;top:916px;font-size:32px;font-weight:500">출처: GenRank.com ${WEEK}</p></html>`,
  end: `${HEAD} body { background: #fff; }
    .card { left: 260px; top: 140px; width: 1400px; height: 780px; border-radius: 56px; background: #F2F4F6; }
    .mark { left: 340px; top: 212px; width: 128px; height: 128px; border-radius: 36px; background: #191F28; color: #fff; display: grid; place-items: center; }
    .mark svg { width: 72px; height: 72px; }
  </style>
  <div class="card" data-in="0"></div><div class="mark" data-in="0.15">${icon.envelope}</div>
  <h1 data-in="0.3" style="left:336px;top:366px;font-size:136px;line-height:1.2;font-weight:800;letter-spacing:-0.045em">리콜 봉투</h1>
  <p data-in="0.5" style="left:340px;top:540px;font:600 60px/1.3 'JetBrains Mono';letter-spacing:-0.04em">recall-envelope.vercel.app</p>
  <p data-in="0.8" style="left:340px;top:716px;font-size:42px;font-weight:700">출처: GenRank.com · GenRank API v2로 제작</p>
  <p class="soft" data-in="0.8" style="left:340px;top:786px;font-size:36px;font-weight:500">${WEEK} · 소비자24 · 국가기술표준원 · 식품안전나라</p></html>`,
};

/** Collects still frames and how many video frames each one stands for. */
class Reel {
  constructor(name) {
    Object.assign(this, { name, stills: [], drawn: 0 });
  }
  async add(page, frames) {
    if (frames <= 0) return;
    const file = path.join(WORK, `${this.name}-${String(this.stills.length).padStart(4, '0')}.png`);
    await page.screenshot({ path: file });
    this.stills.push({ file, frames });
    this.drawn += frames;
  }
  get second() {
    return this.drawn / FPS;
  }
  /** The stills from one second to another, as an ffmpeg list. */
  async list(from, to) {
    const all = this.stills.flatMap(({ file, frames }) => Array(frames).fill(file)).slice(from * FPS, to * FPS);
    if (all.length !== Math.round((to - from) * FPS)) throw new Error(`${this.name} has ${all.length} frames between ${from} and ${to}`);
    const file = path.join(WORK, `${this.name}-${from}.txt`);
    await writeFile(file, all.map((still) => `file '${still}'\nduration ${(1 / FPS).toFixed(8)}`).join('\n'));
    return ['-r', String(FPS), '-f', 'concat', '-safe', '0', '-i', file];
  }
}

/** Browsers draw in BT.709; saying so keeps the grays gray. */
const COLOR = 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+bicubic,format=yuv420p';
const ENCODE = ['-an', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];

async function title(browser, name) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.setContent(TITLES[name], { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const lowest = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-in]')].map((node) => node.getBoundingClientRect().bottom)));
  const widest = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-in]')].map((node) => node.getBoundingClientRect().right)));
  if (lowest > FLOOR || widest > 1840) throw new Error(`${name} reaches ${Math.round(widest)}x${Math.round(lowest)}`);
  const last = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-in]')].map((node) => Number(node.dataset.in))));
  const reel = new Reel(name);
  const moving = Math.ceil((last + 0.7) * FPS);
  for (let at = 0; at < moving; at++) {
    const states = await page.evaluate(() => [...document.querySelectorAll('[data-in]')].map(({ dataset }) => [Number(dataset.in), dataset.from ?? '0,44']));
    // The first line is already half way in on the first frame, so the film never opens on an empty screen.
    const now = at / FPS + (name === 'hook' ? 0.2 : 0);
    await page.evaluate((looks) => document.querySelectorAll('[data-in]').forEach((node, each) => Object.assign(node.style, looks[each])), states.map(([start, from]) => {
      const t = ease((now - start) / 0.6);
      const [x, y] = from.split(',').map((far) => Number(far) * (1 - t));
      return { opacity: String(t), transform: `translate(${x}px, ${y}px)` };
    }));
    await reel.add(page, 1);
  }
  await reel.add(page, SECONDS[name] * FPS - moving);
  await page.close();
  const part = path.join(WORK, `${name}.mp4`);
  await run('ffmpeg', ['-y', '-v', 'error', ...(await reel.list(0, SECONDS[name])), '-vf', COLOR, ...ENCODE, part]);
  return part;
}

/** The headline, the address and the window's edge, with a hole where the app shows through. */
async function frame(browser, { headline, address, source }, name) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const { left, top, width, bar, height } = WINDOW;
  await page.setContent(`${HEAD} body { background: transparent; }
    h1 { position: absolute; z-index: 1; top: 34px; width: 100%; text-align: center; font-size: 82px; line-height: 1.25; font-weight: 800; letter-spacing: -0.04em; }
    .window { position: absolute; left: ${left}px; top: ${top}px; width: ${width}px; height: ${bar + height}px; border-radius: 32px; box-shadow: 0 8px 40px rgb(25 31 40 / 0.10), 0 0 0 2000px #F2F4F6; }
    .bar { height: ${bar}px; border-radius: 32px 32px 0 0; background: #fff; display: flex; align-items: center; justify-content: space-between; padding: 0 40px; font-size: 25px; font-weight: 600; color: #4E5968; }
    .bar b { font: 600 24px/1 "JetBrains Mono"; letter-spacing: -0.02em; color: #191F28; }
  </style><h1>${headline}</h1><div class="window"><div class="bar"><b>${address}</b><span>${source}</span></div></div></html>`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const file = path.join(WORK, `${name}.png`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
  return file;
}

/** Drives the real app for twenty seconds. Returns the reel and when the headline or address changes. */
async function tapThrough(browser) {
  const context = await browser.newContext({ viewport: { width: PAGE.width, height: PAGE.height }, deviceScaleFactor: PAGE.scale, locale: 'ko-KR', bypassCSP: true, permissions: ['clipboard-read', 'clipboard-write'] });
  // The script moves the page itself, so the page must not also scroll.
  await context.addInitScript(() => (Element.prototype.scrollIntoView = () => {}));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const reel = new Reel('app');
  const cuts = [];
  let finger = { x: 560, y: 300 };

  const until = (second) => {
    const left = Math.round(second * FPS) - reel.drawn;
    if (left < 0) throw new Error(`the app scene is ${-left} frames late for second ${second}`);
    return reel.add(page, left);
  };
  const paint = (press = 0) => page.evaluate(({ x, y, press }) => {
    let dot = document.getElementById('demo-finger');
    if (!dot) {
      dot = Object.assign(document.createElement('div'), { id: 'demo-finger' });
      dot.style.cssText = 'position:fixed;left:-17px;top:-17px;z-index:2147483647;width:34px;height:34px;border-radius:50%;border:2.5px solid #fff;box-shadow:0 1px 8px rgb(25 31 40 / 0.35);pointer-events:none';
      document.body.append(dot);
    }
    dot.style.background = `rgb(25 31 40 / ${0.28 + 0.4 * press})`;
    dot.style.transform = `translate(${x}px, ${y}px) scale(${1 - 0.25 * press})`;
  }, { ...finger, press });
  const animate = async (seconds, step) => {
    const frames = Math.round(seconds * FPS);
    for (let at = 1; at <= frames; at++) {
      await step(ease(at / frames));
      await reel.add(page, 1);
    }
  };
  const open = async (target, headline, source) => {
    if (target) await page.goto(BASE + target, { waitUntil: 'load' });
    await page.evaluate(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      return document.fonts.ready;
    });
    cuts.push({ at: reel.second, headline, source, address: HOST + new URL(page.url()).pathname.replace(/\/$/, '') });
    await paint();
  };
  const place = (selector, offset) => page.locator(selector).first().evaluate((node, offset) => {
    scrollTo(0, node.getBoundingClientRect().top + scrollY - offset);
  }, offset);
  const glide = async (selector, seconds, offset) => {
    const [from, to] = await page.locator(selector).first().evaluate((node, offset) => [scrollY, Math.max(0, Math.min(node.getBoundingClientRect().top + scrollY - offset, document.documentElement.scrollHeight - innerHeight))], offset);
    await animate(seconds, (t) => page.evaluate((y) => scrollTo(0, y), from + (to - from) * t));
  };
  const move = async (selector, seconds = 0.45, along = 0.5) => {
    const box = await page.locator(selector).first().boundingBox();
    if (!box || box.y < 0 || box.y + box.height > PAGE.height) throw new Error(`${selector} is not on screen`);
    const from = finger;
    const to = { x: box.x + box.width * along, y: box.y + box.height / 2 };
    await animate(seconds, async (t) => {
      finger = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      // The real pointer goes along, so the page answers it the way it would answer a person.
      await page.mouse.move(finger.x, finger.y);
      return paint();
    });
  };
  const tap = async (selector, seconds, along, leaves = false) => {
    await move(selector, seconds, along);
    await animate(0.13, (t) => paint(t));
    await page.mouse.down();
    await page.mouse.up();
    // A link takes the page away; the next one draws its own finger.
    if (!leaves) await paint();
  };

  // 4 to 16 seconds: a real answer goes in, one tap checks it.
  await open('/', '붙여넣고, 한 번 누르면 끝', ANSWER);
  await place('.desk', 14);
  await until(0.8);
  await tap('[data-preset=stroller]', 0.5);
  await page.waitForFunction(() => document.querySelector('#answer').value.includes('부가부') && !document.querySelector('[data-check-result][aria-busy]'));
  await until(2.4);
  // The answer to the second tap is let through half a second later, so the waiting label is on screen that long.
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route('**/api/check-answer', async (route) => {
    await gate;
    await route.continue();
  });
  await tap('[data-check-form] .button-ink', 0.5, 0.78);
  await until(3.6);
  await page.evaluate(() => document.querySelector('[data-check-result]').replaceChildren());
  release();
  await page.locator('.checked .tx-row').nth(4).waitFor({ state: 'attached' });
  await page.evaluate(() => document.getAnimations().forEach((each) => {
    each.pause();
    each.currentTime = 0;
  }));
  finger = { x: 560, y: 36 };
  await page.mouse.move(2, 2);
  await paint();
  await glide('[data-check-result]', 0.6, 6);
  const length = await page.evaluate(() => Math.max(0, ...document.getAnimations().map((each) => each.effect.getComputedTiming().endTime)));
  await animate(1.8, (t) => page.evaluate((now) => document.getAnimations().forEach((each) => (each.currentTime = now)), length * t));
  await page.evaluate(() => document.getAnimations().forEach((each) => each.finish()));
  const seen = await page.locator('.checked .tx-row').evaluateAll((rows) => rows.filter((row) => row.getBoundingClientRect().bottom <= innerHeight + 1).map((row) => `${row.querySelector('.tx-title').textContent} ${row.querySelector('.ink').textContent}`));
  for (const row of ['스토케 요요3 일치 1건', '부가부 버터플라이 다른 제품 1건', '잉글레시나 퀴드3 공표 없음']) if (!seen.includes(row)) throw new Error(`"${row}" is not on screen: ${seen}`);
  await until(8);
  const row = (name) => `.checked .tx-row:has-text("${name}") > summary`;
  await move(row('스토케 요요3'), 0.5, 0.62);
  await until(9.4);
  await move(row('부가부 버터플라이'), 0.5, 0.62);
  await until(10.8);
  await move(row('잉글레시나 퀴드3'), 0.5, 0.62);
  await until(12);

  // 16 to 24 seconds: from the red row to the notice, the letter and the box.
  cuts.push({ at: reel.second, headline: '빨간 줄을 누르면 공표 원문까지', source: ANSWER, address: HOST });
  await tap(row('스토케 요요3'), 0.35, 0.62);
  await glide('.checked .tx-row', 0.35, 10);
  await until(13.1);
  await tap('.checked .tx-row[open] a[href^="/recall/"]', 0.3, 0.94, true);
  await page.waitForURL('**/recall/**');
  await page.waitForLoadState('load');
  finger = { x: 560, y: 320 };
  await open(null, '교환·환불 문의도 바로 복사', NOTICE);
  await until(14.4);
  await glide('#next-title', 0.5, 40);
  await tap('[data-copy=inquiry]', 0.35, 0.8);
  await page.locator('[data-copy][data-done]', { hasText: '교환 문의 복사 완료' }).waitFor();
  if (!(await page.evaluate(() => navigator.clipboard.readText())).includes('스토케 요요3')) throw new Error('the letter was not copied');
  await until(16.6);
  await tap('[data-keep]', 0.35, 0.6);
  await page.locator('[data-keep][data-done]').waitFor();
  await until(17.8);
  finger = { x: 590, y: 320 };
  await open('/box', '보관함은 열 때마다 새 공표와 다시 대조', '로그인 없이 이 브라우저에만 저장');
  await page.locator('[data-box] .ink', { hasText: /필요|일치|공표/ }).waitFor();
  await place('#box', 20);
  await until(SECONDS.app);

  if (await page.locator('.sample').count()) throw new Error('the app shows a sample banner');
  if (errors.length) throw new Error(errors.join('; '));
  await context.close();
  return { reel, cuts };
}

async function app(browser) {
  const { reel, cuts } = await tapThrough(browser);
  return Promise.all(cuts.map(async ({ at, headline, address, source }, index) => {
    const to = cuts[index + 1]?.at ?? SECONDS.app;
    const plate = await frame(browser, { headline, address, source }, `plate-${index}`);
    const part = path.join(WORK, `app-${index}.mp4`);
    await run('ffmpeg', ['-y', '-v', 'error', ...(await reel.list(at, to)), '-i', plate,
      '-filter_complex', `[0:v]format=gbrp,scale=${WINDOW.width}:${WINDOW.height},pad=1920:1080:${WINDOW.left}:${WINDOW.top + WINDOW.bar}:white[app];[app][1:v]overlay=0:0:format=gbrp,${COLOR}`, ...ENCODE, part]);
    return part;
  }));
}

const browser = await chromium.launch();
try {
  await rm(WORK, { recursive: true, force: true });
  await mkdir(WORK, { recursive: true });
  const parts = (await Promise.all([title(browser, 'hook'), app(browser), title(browser, 'stat'), title(browser, 'end')])).flat();
  const joined = path.join(WORK, 'parts.txt');
  await writeFile(joined, parts.map((part) => `file '${part}'`).join('\n'));
  const film = path.join(OUT, 'recall-envelope-demo-muted.mp4');
  await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', joined, '-c', 'copy', '-an', '-movflags', '+faststart', film]);
  const stills = path.join(OUT, 'demo-frames');
  await rm(stills, { recursive: true, force: true });
  await mkdir(stills, { recursive: true });
  const keyframes = { 'va-01-hook': 2, 'va-02-zoom': 11, 'va-03-stat': 28, 'va-04-endcard': 36 };
  await Promise.all(Object.entries(keyframes).map(([name, second]) => run('ffmpeg', ['-y', '-v', 'error', '-ss', String(second), '-i', film, '-frames:v', '1', path.join(stills, `${name}.png`)])));
  await rm(WORK, { recursive: true, force: true });
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate,nb_frames', '-of', 'compact', film]);
  console.log(stdout.trim());
} finally {
  await browser.close();
}
