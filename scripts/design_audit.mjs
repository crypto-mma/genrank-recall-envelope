#!/usr/bin/env node
// Checks the design against its own rules: in the source, and in what Chromium draws at 375px and 1280px.
// The forbidden effects are written in pieces so the hygiene scan does not trip over this file.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { render } from './render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TOKENS = [
  ['--bg', '#faf8f4', '바탕'], ['--surface', '#fffdf9', '봉투와 카드'], ['--ink', '#1a1917', '제목, 주 버튼'], ['--soft', '#57534a', '보조 글, 다른 제품 도장'],
  ['--muted', '#6f6a60', '출처, 안내'], ['--same-ink', '#e11d48', '경고. 그 제품의 공표가 있을 때만'], ['--clear-ink', '#0f766e', '안전 쪽. 공표를 찾지 못함'], ['--flap-paper', '#f3ede2', '봉투 덮개'],
];
export const PAGES = ['/', '/?q=ZX-90817', '/check?preset=suv', '/box', '/brand/stokke', '/category/strollers', '/q/lightweight-strollers-travel-ko', '/recall/kats-10021263?model=A1642', '/week/2026-52'];
const GRADIENT = new RegExp(['(?:linear|radial|conic)-grad', 'ient|<(?:linear|radial)Grad', 'ient'].join(''), 'gi');
const GLASS = new RegExp(['backdrop', '-filter'].join(''), 'gi');
/** A thick line down the left edge only, drawn as a border or as an inset shadow. */
const BAND = /border-(?:left|inline-start)(?:-width)?\s*:\s*(?!0\b|none)[^;}]+|box-shadow\s*:\s*inset\s+[1-9]\d*px\s+0(?:px)?\s+0/gi;
const EMOJI = /\p{Emoji_Presentation}|\uFE0F/gu;
/** AI answers are shown as they were given, so only our own words and marks are searched. */
const own = (html) => html.replace(/<(ol|div|blockquote) class="(?:stamped )?quote">[\s\S]*?<\/\1>|<textarea[\s\S]*?<\/textarea>/g, '');

export async function auditSource() {
  const css = (await readFile(path.join(ROOT, 'public', 'styles.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  const pages = await Promise.all(PAGES.map(async (target) => own((await render(target)).text)));
  const all = [css, ...pages].join('\n');
  const count = (pattern) => all.match(pattern)?.length ?? 0;
  return {
    counts: { 'linear·radial 색 번짐': count(GRADIENT), '유리 효과': count(GLASS), '그림 문자 아이콘': count(EMOJI), '왼쪽 색 띠': count(BAND) },
    tokens: TOKENS.map(([token, expected, use]) => ({ token, expected, use, value: new RegExp(`${token}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? null })),
  };
}

/** Reads the computed styles of everything on the open page. Runs in the browser. */
function inspect() {
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const rgba = (colour) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = colour;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const light = (rgb) => rgb.slice(0, 3).map((part) => part / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)).reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0);
  const ground = (node) => {
    for (let each = node; each; each = each.parentElement) {
      const colour = rgba(getComputedStyle(each).backgroundColor);
      if (colour[3] > 0.99) return colour;
    }
    return [255, 255, 255, 1];
  };
  const effects = [];
  let lowest = { ratio: Infinity, text: '' };
  let texts = 0;
  for (const node of document.body.querySelectorAll('*')) {
    if (!node.checkVisibility()) continue;
    const style = getComputedStyle(node);
    if (style.backgroundImage.includes('gradient')) effects.push(`color blend: ${node.className}`);
    if ((style.backdropFilter ?? 'none') !== 'none') effects.push(`glass: ${node.className}`);
    if (parseFloat(style.borderLeftWidth) >= parseFloat(style.borderRightWidth) + 2) effects.push(`left band: ${node.className}`);
    if (node.closest('svg') || ![...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim())) continue;
    const { width, height } = node.getBoundingClientRect();
    if (width <= 1 || height <= 1) continue;
    const [text, back] = [light(rgba(style.color)), light(ground(node))];
    const ratio = (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05);
    texts++;
    if (ratio < lowest.ratio) lowest = { ratio, text: `${node.className || node.localName}: ${node.textContent.trim().slice(0, 24)}` };
  }
  const at = (selector) => document.querySelector(selector);
  const card = at('.card');
  return {
    effects, lowest, texts,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    drawn: {
      bg: getComputedStyle(document.body).backgroundColor, card: card && getComputedStyle(card).backgroundColor, ink: getComputedStyle(document.body).color,
      same: at('.stamp-same') && getComputedStyle(at('.stamp-same')).color,
    },
    gutter: card && Math.round(card.getBoundingClientRect().left),
    padding: card && parseFloat(getComputedStyle(card).paddingLeft),
    fonts: { Pretendard: [...document.fonts].some(({ family, status }) => /Pretendard/.test(family) && status === 'loaded'), 'IBM Plex Mono': [...document.fonts].some(({ family, status }) => /IBM Plex Mono/.test(family) && status === 'loaded') },
  };
}

const rgb = (hex) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;

/** base: a running site, or nothing to draw the pages from this checkout. */
export async function auditDrawn(browser, base = '') {
  const origin = base || 'https://recall.example';
  const types = { css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' };
  const expected = Object.fromEntries(TOKENS.map(([token, value]) => [token, rgb(value)]));
  return Promise.all([[375, 812], [1280, 800]].map(async ([width, height]) => {
    const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', reducedMotion: 'reduce' });
    if (!base) {
      await context.route(`${origin}/**`, async (route) => {
        const url = new URL(route.request().url());
        const type = types[url.pathname.split('.').at(-1)];
        if (type) return route.fulfill({ body: await readFile(path.join(ROOT, 'public', url.pathname)), contentType: type });
        const { status, headers, bytes } = await render(url.pathname + url.search);
        return route.fulfill({ status, headers: Object.fromEntries(headers), body: bytes });
      });
    }
    const page = await context.newPage();
    const problems = [];
    let front;
    let lowest = { ratio: Infinity };
    let texts = 0;
    for (const target of PAGES) {
      await page.goto(origin + target, { waitUntil: 'load' });
      await page.evaluate(() => document.querySelectorAll('details').forEach((each) => (each.open = true)));
      await page.evaluate(() => document.fonts.ready);
      const seen = await page.evaluate(inspect);
      front ??= seen;
      texts += seen.texts;
      if (seen.lowest.ratio < lowest.ratio) lowest = { ...seen.lowest, target };
      problems.push(...seen.effects.map((effect) => `${width}px ${target} ${effect}`));
      if (seen.overflow > 0) problems.push(`${width}px ${target} overflow ${seen.overflow}px`);
    }
    for (const [name, token] of [['bg', '--bg'], ['card', '--surface'], ['ink', '--ink'], ['same', '--same-ink']]) {
      if (front.drawn[name] !== expected[token]) problems.push(`${width}px ${name} is drawn ${front.drawn[name]}, not ${expected[token]}`);
    }
    for (const [font, loaded] of Object.entries(front.fonts)) if (!loaded) problems.push(`${width}px ${font} did not load`);
    if (lowest.ratio < 4.5) problems.push(`${width}px contrast ${lowest.ratio.toFixed(2)} at ${lowest.target} ${lowest.text}`);
    await context.close();
    return { width, problems, contrast: lowest.ratio, texts, gutter: front.gutter, padding: front.padding, fonts: front.fonts };
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { chromium } = await import('playwright');
  const base = process.argv.find((arg) => arg.startsWith('--base='))?.slice(7).replace(/\/$/, '');
  const browser = await chromium.launch();
  const [{ counts, tokens }, drawn] = await Promise.all([auditSource(), auditDrawn(browser, base)]).finally(() => browser.close());
  const problems = [...Object.entries(counts).filter(([, count]) => count).map(([name, count]) => `${name}: ${count}`), ...tokens.filter(({ value, expected }) => value !== expected).map(({ token, value, expected }) => `${token} is ${value}, not ${expected}`), ...drawn.flatMap((each) => each.problems)];
  console.log(`source: ${Object.entries(counts).map(([name, count]) => `${name} ${count}`).join(', ')}; ${tokens.length} tokens`);
  for (const { width, contrast, texts, gutter, padding } of drawn) console.log(`${width}px: ${PAGES.length} pages, ${texts} texts, lowest contrast ${contrast.toFixed(2)}:1, gutter ${gutter}px, card padding ${padding}px`);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('design audit: 0 problems');
}
