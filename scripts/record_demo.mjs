#!/usr/bin/env node
// Records the muted, captioned demo from the running app: artifacts/recall-envelope-demo-muted.mp4 (1920x1080, 30 fps, H.264).
//
//   node scripts/record_demo.mjs                 drives a local Worker with this week's measured GenRank answers
//   node scripts/record_demo.mjs --base=https://...   drives a deployed one
//
// Every number in a caption is read from bench/recall-match-report.json or from the page on screen.
// Each scene is drawn frame by frame, so scrolling is smooth and text is never blurred by video capture.

import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { startWorker } from './local_worker.mjs';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'artifacts');
const WORK = path.join(OUT, 'frames');
const FPS = 30;
const given = process.argv.find((arg) => arg.startsWith('--base='))?.slice(7).replace(/\/$/, '');
/** 1280x720 CSS pixels drawn at 1.5x fill 1920x1080. */
const VIEW = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, locale: 'ko-KR' };
/** Height of the address bar drawn above a deployed site, in CSS pixels. */
const BAR = given ? 44 : 0;
/** Distance from the caption to the bottom edge, in video pixels. */
const CAPTION_CLEARANCE = 96;
const FONT = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css';

const report = JSON.parse(await readFile(path.join(ROOT, 'bench', 'recall-match-report.json'), 'utf8'));
const number = (value) => value.toLocaleString('ko-KR');
const total = number(report.recall_snapshot.count);
const worker = given ? null : await startWorker(8793, 9333);
const BASE = given ?? worker.base;
const LIVE_LABEL = given ? new URL(given).host : 'github.com/crypto-mma/genrank-recall-envelope';

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Collects still frames and how long each one stays on screen. */
class Scene {
  constructor(name, page, seconds) {
    Object.assign(this, { name, page, seconds, frames: [], drawn: 0, cursor: { x: 640, y: 420 }, caption: '' });
  }
  async open(target) {
    await this.page.goto(BASE + target, { waitUntil: 'load' });
    if (BAR) await this.addressBar(target);
    await this.dress();
  }
  /** Shows where the page lives, the way a browser window would, and moves the page down by its height. */
  async addressBar(target) {
    await this.page.evaluate(({ height, host, path }) => {
      const bar = document.createElement('div');
      bar.id = 'demo-address';
      bar.style.cssText = `position:fixed;inset:0 0 auto;height:${height}px;z-index:2147483645;display:flex;align-items:center;justify-content:center;background:#18181B;font:600 19px/1 "Pretendard Variable","Apple SD Gothic Neo",sans-serif;color:#fff`;
      const field = document.createElement('div');
      field.style.cssText = 'padding:7px 26px;border-radius:7px;background:#3A3A3F;white-space:nowrap';
      field.textContent = host + path;
      bar.append(field);
      document.body.append(bar);
      document.documentElement.style.paddingTop = `${height}px`;
    }, { height: BAR, host: new URL(BASE).host, path: target === '/' ? '' : target });
  }
  /** Adds the caption bar and the pointer on top of the page; neither moves its layout. */
  async dress() {
    await this.page.evaluate(({ clearance }) => {
      const bar = document.createElement('div');
      bar.id = 'demo-caption';
      bar.style.cssText = `position:fixed;left:50%;bottom:${clearance}px;transform:translateX(-50%);z-index:2147483646;max-width:1120px;padding:13px 28px;border-radius:12px;background:#111113;color:#fff;font:700 29px/1.35 "Pretendard Variable","Apple SD Gothic Neo",sans-serif;letter-spacing:-0.02em;text-align:center;white-space:nowrap;box-shadow:0 0 0 2px #fff`;
      const dot = document.createElement('div');
      dot.id = 'demo-cursor';
      dot.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;width:26px;height:26px;pointer-events:none';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 26 26');
      const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      arrow.setAttribute('d', 'M3 2v19l5-4.600 3.300 7.300 3.600-1.600-3.300-7.200H19z');
      arrow.setAttribute('fill', '#18181B');
      arrow.setAttribute('stroke', '#fff');
      arrow.setAttribute('stroke-width', '1.800');
      svg.append(arrow);
      dot.append(svg);
      document.body.append(bar, dot);
      document.documentElement.style.scrollBehavior = 'auto';
    }, { clearance: CAPTION_CLEARANCE / VIEW.deviceScaleFactor });
    await this.page.evaluate(() => document.fonts.ready);
    await this.paint();
  }
  async paint() {
    await this.page.evaluate(({ caption, x, y }) => {
      const bar = document.getElementById('demo-caption');
      bar.textContent = caption;
      bar.style.display = caption ? 'block' : 'none';
      document.getElementById('demo-cursor').style.transform = `translate(${x}px, ${y}px)`;
    }, { caption: this.caption, ...this.cursor });
  }
  async shot(count) {
    const file = path.join(WORK, `${this.name}-${String(this.frames.length).padStart(4, '0')}.jpg`);
    await this.page.screenshot({ path: file, type: 'jpeg', quality: 95 });
    this.frames.push({ file, count });
    this.drawn += count;
  }
  async say(caption) {
    this.caption = caption;
    await this.paint();
    const width = await this.page.evaluate(() => document.getElementById('demo-caption').scrollWidth);
    if (width > 1120) throw new Error(`caption is too wide (${width}px): ${caption}`);
  }
  async hold(seconds) {
    await this.paint();
    await this.shot(Math.round(seconds * FPS));
  }
  /** Holds until this many seconds of the scene have passed. */
  async until(second) {
    const left = Math.round(second * FPS) - this.drawn;
    if (left < 0) throw new Error(`${this.name} is ${-left} frames late for second ${second}`);
    if (left) await this.hold(left / FPS);
  }
  async animate(seconds, step) {
    const count = Math.round(seconds * FPS);
    for (let at = 1; at <= count; at++) {
      await step(ease(at / count));
      await this.paint();
      await this.shot(1);
    }
  }
  async scrollTo(selector, seconds, offset = 90) {
    const [from, to] = await this.page.evaluate(({ selector, offset, bar }) => {
      const top = selector === 'top' ? 0 : document.querySelector(selector).getBoundingClientRect().top + scrollY - offset - bar;
      return [scrollY, Math.max(0, Math.min(top, document.documentElement.scrollHeight - innerHeight))];
    }, { selector, offset, bar: BAR });
    await this.animate(seconds, (t) => this.page.evaluate((y) => window.scrollTo(0, y), from + (to - from) * t));
  }
  async point(selector, seconds = 0.6) {
    const box = await this.page.locator(selector).first().boundingBox();
    if (!box || box.y < BAR || box.y > 700) throw new Error(`${selector} is not on screen`);
    const from = this.cursor;
    const to = { x: box.x + Math.min(box.width / 2, 120), y: box.y + box.height / 2 };
    await this.animate(seconds, (t) => {
      this.cursor = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    });
  }
  async outline(selector) {
    await this.page.locator(selector).first().evaluate((node) => {
      node.style.outline = '3px solid #B93824';
      node.style.outlineOffset = '5px';
    });
  }
  async type(selector, text) {
    await this.page.locator(selector).fill('');
    for (const char of text) {
      await this.page.locator(selector).pressSequentially(char);
      await this.hold(0.1);
    }
  }
}

const POWER = '/category/products-electronics-power';
const QUESTION = '/question/power-banks-ko';
const RECALL = '/recall/kats-10021263';
const power = report.categories.find(({ key }) => key === 'products-electronics-power');

const scenes = {
  async home(scene) {
    await scene.open('/');
    await scene.say('AI가 추천한 제품, 결제 전에 리콜부터 확인하세요');
    await scene.hold(2.6);
    await scene.point('.seal', 0.7);
    await scene.say(`2024~2026년 정부 리콜·회수 공표 ${total}건과 대조합니다`);
    await scene.until(6.2);
    await scene.scrollTo('#categories', 1.4, 24);
    await scene.say(`${report.categories_scanned}개 카테고리의 AI 추천 상위 20개에서 공표가 있는 브랜드 ${report.matched_brands}곳`);
    await scene.until(10.4);
    await scene.point(`a[href="${POWER}"]`, 0.7);
    await scene.until(12);
  },
  async category(scene) {
    await scene.open(POWER);
    await scene.say(`충전기·보조배터리 AI 추천 ${power.ranked}개 중 ${power.with_notices}개는 공표가 있는 브랜드`);
    await scene.until(4);
    await scene.outline('.versus div:first-child');
    await scene.say(`AI 답변 ${power.answers}건 중 리콜을 말한 답변은 ${power.answers_with_recall_words}건`);
    await scene.until(7.6);
    await scene.scrollTo('#ranked-title', 1.2, 24);
    await scene.say('GenRank 순위 옆에 정부 공표 건수를 나란히 놓았어요');
    await scene.until(11);
    await scene.scrollTo('.audit tbody tr:nth-child(7)', 1, 120);
    await scene.point('.audit tbody tr:nth-child(7) .source a', 0.6);
    await scene.outline('.audit tbody tr:nth-child(7) .source');
    await scene.say(`순위마다 GenRank 원본 링크와 측정 주 ${report.week.split(' ')[0]}`);
    await scene.until(14.4);
    await scene.say(`조사한 AI 답변 ${number(report.answers_read)}건 중 리콜 언급은 단 ${report.answers_with_recall_words}건`);
    await scene.until(18);
  },
  async question(scene) {
    await scene.open(QUESTION);
    await scene.say('"가장 좋은 보조배터리는?" AI 6종의 실제 답변 원문');
    await scene.until(2.8);
    await scene.scrollTo('.side-by-side', 1.2, 20);
    await scene.say('왼쪽은 AI가 한 말, 오른쪽은 정부가 공표한 기록');
    await scene.until(6.4);
    await scene.point('.gov-notices li:nth-child(2) .record-link', 0.6);
    await scene.until(8.2);
    await scene.open(RECALL);
    await scene.say('앤커 보조배터리 A1642, 정부 공표 원문 정보');
    await scene.until(10.6);
    await scene.scrollTo('#check-title', 1, 110);
    await scene.say('내 제품 라벨의 모델명만 넣으면');
    await scene.point('#model', 0.5);
    await scene.type('#model', 'A1642');
    await scene.point('.checker button[type=submit]', 0.4);
    await scene.page.click('.checker button[type=submit]');
    await scene.page.locator('[data-verdict] .found').waitFor();
    await scene.outline('[data-verdict]');
    await scene.say('대상 번호인지 바로 알 수 있어요');
    await scene.until(18);
  },
  async act(scene) {
    await scene.open(`${RECALL}?model=A1642`);
    await scene.scrollTo('.tear', 0.8, 20);
    await scene.say('교환·환불 문의 문구가 이미 채워져 있어요');
    await scene.until(2.6);
    await scene.scrollTo('[data-copy=inquiry]', 0.6, 330);
    await scene.point('[data-copy=inquiry]', 0.5);
    await scene.page.click('[data-copy=inquiry]');
    await scene.page.locator('[data-copy][data-done]').waitFor();
    await scene.say('한 번 눌러 복사하고 고객센터에 보내세요');
    await scene.until(5.8);
    await scene.scrollTo('#others-title', 1, 40);
    await scene.say('공표 이력 0건인 같은 카테고리 추천 브랜드도 비교');
    await scene.until(9.4);
    await scene.scrollTo('.keep-row', 1, 280);
    await scene.point('[data-keep]', 0.4);
    await scene.page.click('[data-keep]');
    await scene.page.locator('[data-keep][data-done]').waitFor();
    await scene.say("'내 집 보관함'에 넣으면 새 공표를 다시 대조해요");
    await scene.until(14);
  },
  async phone(scene, browser) {
    const context = await browser.newContext({ viewport: { width: 375, height: 640 }, deviceScaleFactor: 2, locale: 'ko-KR', isMobile: true, hasTouch: true });
    const shots = [];
    for (const target of ['/', POWER, `${RECALL}?model=A1642`]) {
      const page = await context.newPage();
      await page.goto(BASE + target, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      shots.push((await page.screenshot({ type: 'jpeg', quality: 95, clip: { x: 0, y: 0, width: 375, height: 1500 }, fullPage: true })).toString('base64'));
    }
    await context.close();
    await scene.page.setContent(`<!doctype html><html lang="ko"><link rel="stylesheet" href="${FONT}"><style>
      body{margin:0;height:720px;background:#F2EFE7;overflow:hidden;font-family:"Pretendard Variable";color:#18181B}
      .phones{display:flex;justify-content:center;gap:44px;padding-top:28px}
      .phone{width:334px;height:570px;overflow:hidden;border:2px solid #18181B;border-radius:22px;background:#fff}
      .phone img{display:block;width:334px}
      .end{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding-bottom:40px;text-align:center}
      .card{width:940px;padding:52px 40px 44px;background:#fff;border:2px solid #18181B}
      h1{margin:0;font-size:66px;font-weight:800;letter-spacing:-.03em}
      .card p{margin:16px 0 0;font-size:27px;font-weight:600;line-height:1.5}
      .url{color:#B93824}
    </style><div class="phones">${shots.map((shot) => `<div class="phone"><img src="data:image/jpeg;base64,${shot}"></div>`).join('')}</div>
    <div class="end"><div class="card"><h1>리콜 봉투</h1><p>결제 전, AI 추천 브랜드의 정부 리콜 기록 대조</p><p class="url">${LIVE_LABEL}</p>
    <p>출처: GenRank.com · 소비자24<br>국가기술표준원 · 식품안전나라</p></div></div></html>`, { waitUntil: 'load' });
    scene.cursor = { x: -60, y: -60 };
    await scene.dress();
    await scene.say('휴대폰 375px 화면에서도 같은 순서로 확인하세요');
    await scene.until(1.8);
    await scene.animate(3, (t) => scene.page.evaluate((y) => document.querySelectorAll('.phone img').forEach((image) => (image.style.transform = `translateY(${-y}px)`)), 420 * t));
    await scene.until(6);
    await scene.page.evaluate(() => {
      document.querySelector('.phones').style.display = 'none';
      document.querySelector('.end').style.display = 'flex';
    });
    await scene.say('');
    await scene.until(12);
  },
};
const LENGTH = { home: 12, category: 18, question: 18, act: 14, phone: 12 };

const browser = await chromium.launch();
try {
  await rm(WORK, { recursive: true, force: true });
  await mkdir(WORK, { recursive: true });
  const parts = await Promise.all(Object.entries(scenes).map(async ([name, play]) => {
    const context = await browser.newContext({ ...VIEW, permissions: ['clipboard-read', 'clipboard-write'], bypassCSP: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    const scene = new Scene(name, page, LENGTH[name]);
    await play(scene, browser);
    if (await page.locator('.sample').count()) throw new Error(`${name} shows a sample banner`);
    if (errors.length) throw new Error(`${name}: ${errors.join('; ')}`);
    if (scene.drawn !== LENGTH[name] * FPS) throw new Error(`${name} has ${scene.drawn} frames`);
    await context.close();
    const list = path.join(WORK, `${name}.txt`);
    await writeFile(list, scene.frames.flatMap(({ file, count }) => Array(count).fill(`file '${file}'\nduration ${(1 / FPS).toFixed(8)}`)).join('\n'));
    const part = path.join(WORK, `${name}.mp4`);
    await run('ffmpeg', ['-y', '-v', 'error', '-r', String(FPS), '-f', 'concat', '-safe', '0', '-i', list, '-an', '-vf', 'scale=1920:1080:out_range=tv,format=yuv420p', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', part]);
    return part;
  }));
  const joined = path.join(WORK, 'parts.txt');
  await writeFile(joined, parts.map((part) => `file '${part}'`).join('\n'));
  const film = path.join(OUT, 'recall-envelope-demo-muted.mp4');
  await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', joined, '-c', 'copy', '-an', '-movflags', '+faststart', film]);
  const stills = path.join(OUT, 'demo-frames');
  await mkdir(stills, { recursive: true });
  const keyframes = { 'at-10s': 10, 'at-38s': 38, 'at-66s': 66, endcard: 71 };
  await Promise.all(Object.entries(keyframes).map(([name, second]) => run('ffmpeg', ['-y', '-v', 'error', '-ss', String(second), '-i', film, '-frames:v', '1', path.join(stills, `${name}.png`)])));
  await rm(WORK, { recursive: true, force: true });
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate', '-of', 'compact', film]);
  console.log(stdout.trim());
} finally {
  await browser.close();
  worker?.stop();
}
