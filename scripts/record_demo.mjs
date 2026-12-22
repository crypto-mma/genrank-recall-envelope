#!/usr/bin/env node
// Records the muted, captioned demo from the running app: artifacts/recall-envelope-demo-muted.mp4 (1920x1080, 30 fps, H.264).
//
//   node scripts/record_demo.mjs                 drives a local Worker with this week's measured GenRank answers
//   node scripts/record_demo.mjs --base=https://...   drives a deployed one
//
// Every number in a caption is read from data/snapshots/2026-52.json or from the page on screen.
// Each scene is drawn frame by frame, so scrolling is smooth and text is never blurred by video capture.

import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { encodeBox } from '../public/codes.js';
import { outOf } from '../src/stats.ts';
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

const number = (value) => value.toLocaleString('ko-KR');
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
    }, { height: BAR, host: new URL(BASE).host, path: target === '/' ? '' : target.replace(/(?<=b=.{12}).+/, '…') });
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

const RECALL = '/recall/kats-10020829';
const { recommendation_questions: group, mandatory_notices: forced } = JSON.parse(await readFile(path.join(ROOT, 'data', 'snapshots', '2026-52.json'), 'utf8'));
const naming = group.naming_a_brand_with_notices;
/** A real answer, taken from the running app and pasted back as a visitor would. */
const pasted = await fetch(`${BASE}/api/check-answer?preset=stroller`).then((response) => response.json());
const box = encodeBox([{ brand: '앤커', model: 'A1642', recall: 'kats-10021263' }, { brand: '부가부', model: '폭스5', recall: '' }]);

const scenes = {
  async paste(scene) {
    await scene.open('/');
    await scene.say('AI가 추천해 준 글, 결제 전에 그대로 붙여넣으세요');
    await scene.hold(1.3);
    await scene.point('#answer', 0.5);
    await scene.page.fill('#answer', pasted.text);
    await scene.hold(0.8);
    await scene.point('[data-check-form] .button-ink', 0.4);
    await scene.page.click('[data-check-form] .button-ink');
    await scene.page.locator('[data-check-result] .checked').waitFor();
    await scene.say('문장 옆에 정부 리콜 공표 도장이 바로 찍혀요');
    await scene.until(3.6);
    await scene.scrollTo('[data-check-result]', 0.8, 16);
    const red = '.checked > .stamped li:has(.ink-same)';
    await scene.outline(red);
    await scene.until(7.4);
    await scene.say('스토케 요요3는 제품 일치, 부가부는 같은 브랜드의 다른 제품');
    await scene.until(10.6);
    await scene.scrollTo('.checked .verdicts', 1, 90);
    await scene.say('이름마다 GenRank.com 순위와 원문 링크, 측정 주 2026-52주');
    await scene.until(12.4);
    await scene.point('.verdicts a[href*="genrank.com/"]', 0.5);
    await scene.until(16);
  },
  async evidence(scene) {
    await scene.open('/week/2026-52');
    await scene.say(`GenRank API v2로 읽은 추천 답변 ${number(group.answers)}건을 정부 공표와 대조`);
    await scene.until(4);
    await scene.scrollTo('#change-title', 0.9, 20);
    await scene.outline('.ledger tbody tr:nth-child(4)');
    await scene.say(`공표를 짚어 준 답변은 ${outOf(naming.warned, naming.answers)}`);
    await scene.until(8.4);
    await scene.outline('.ledger tbody tr:nth-child(5)');
    await scene.say(`강제 회수 ${number(forced.all)}건 중 AI 상위 브랜드 것은 ${forced.of_ranked_brands}건뿐`);
    await scene.until(12);
    await scene.page.evaluate(() => (document.getElementById('baseline').open = true));
    await scene.scrollTo('#baseline', 1, 40);
    await scene.say('리콜을 말한 반대 사례도 GenRank.com 원문과 함께 공개');
    await scene.until(16);
  },
  async number(scene) {
    await scene.open(RECALL);
    await scene.say('중고로 들인 유모차라면 라벨 번호로 한 번 더');
    await scene.until(2.6);
    await scene.scrollTo('#check-title', 0.9, 110);
    await scene.point('#model', 0.5);
    await scene.type('#model', 'YOYO3');
    await scene.point('.checker button[type=submit]', 0.4);
    await scene.page.click('.checker button[type=submit]');
    await scene.page.locator('[data-verdict] .found').waitFor();
    await scene.outline('[data-verdict]');
    await scene.say('공표된 번호인지 바로 알려 드려요');
    await scene.until(7.6);
    await scene.say('교환·환불 문의 문구도 한 번에 복사');
    await scene.scrollTo('[data-copy=inquiry]', 0.9, 400);
    await scene.point('[data-copy=inquiry]', 0.5);
    await scene.page.click('[data-copy=inquiry]');
    await scene.page.locator('[data-copy][data-done]').waitFor();
    await scene.until(12);
  },
  async box(scene) {
    await scene.open(`/box?b=${box}`);
    await scene.say('우리 집 점검표는 로그인 없이 주소 하나로 가족과 공유');
    await scene.until(4.4);
    await scene.scrollTo('.verdicts', 0.8, 60);
    await scene.point('a[href^="/box.ics"]', 0.6);
    await scene.outline('a[href^="/box.ics"]');
    await scene.say('매주 월요일, 캘린더가 새 공표 대조를 알려 줘요');
    await scene.until(10);
  },
  async phone(scene, browser) {
    const context = await browser.newContext({ viewport: { width: 375, height: 640 }, deviceScaleFactor: 2, locale: 'ko-KR', isMobile: true, hasTouch: true });
    const shots = [];
    /** A 375px page drawn 334px wide. */
    const SCALE = 334 / 375;
    for (const target of ['/check?preset=stroller', '/question/lightweight-strollers-travel-ko', `${RECALL}?model=YOYO3`]) {
      const page = await context.newPage();
      await page.goto(BASE + target, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      // Each phone ends on the part the caption is about; the question page on the first answer with a red stamp under it.
      const stamped = page.locator('.under-answer:has(.ink-same)').first();
      const to = (await stamped.count()) ? await stamped.evaluate((node) => node.getBoundingClientRect().top + scrollY - 260) : 470;
      const image = await page.screenshot({ type: 'jpeg', quality: 95, clip: { x: 0, y: 0, width: 375, height: to + 660 }, fullPage: true });
      shots.push({ image: image.toString('base64'), from: Math.max(0, to - 470), to });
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
    </style><div class="phones">${shots.map((shot) => `<div class="phone"><img src="data:image/jpeg;base64,${shot.image}" style="transform:translateY(${-shot.from * SCALE}px)"></div>`).join('')}</div>
    <div class="end"><div class="card"><h1>리콜 봉투</h1><p>AI가 추천한 물건, 정부 리콜 공표와 대조</p><p class="url">${LIVE_LABEL}</p>
    <p><b>GenRank.com</b> 데이터 · <b>GenRank API v2</b>로 제작<br>정부 공표: 소비자24 · 국가기술표준원 · 식품안전나라</p></div></div></html>`, { waitUntil: 'load' });
    scene.cursor = { x: -60, y: -60 };
    await scene.dress();
    await scene.say('휴대폰에서는 답변 바로 아래에 공표가 붙어요');
    await scene.until(1.8);
    await scene.animate(3, (t) => scene.page.evaluate((tops) => document.querySelectorAll('.phone img').forEach((image, at) => (image.style.transform = `translateY(${-tops[at]}px)`)), shots.map(({ from, to }) => (from + (to - from) * t) * SCALE)));
    await scene.until(7.5);
    await scene.page.evaluate(() => {
      document.querySelector('.phones').style.display = 'none';
      document.querySelector('.end').style.display = 'flex';
    });
    await scene.say('');
    await scene.until(14);
  },
};
const LENGTH = { paste: 16, evidence: 16, number: 12, box: 10, phone: 14 };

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
  await rm(stills, { recursive: true, force: true });
  await mkdir(stills, { recursive: true });
  const keyframes = { 'at-06s': 6, 'at-35s': 35, endcard: 66 };
  await Promise.all(Object.entries(keyframes).map(([name, second]) => run('ffmpeg', ['-y', '-v', 'error', '-ss', String(second), '-i', film, '-frames:v', '1', path.join(stills, `${name}.png`)])));
  await rm(WORK, { recursive: true, force: true });
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,pix_fmt,r_frame_rate', '-of', 'compact', film]);
  console.log(stdout.trim());
} finally {
  await browser.close();
  worker?.stop();
}
