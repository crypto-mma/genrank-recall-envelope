#!/usr/bin/env node
// Draws the 1200x630 share cards into public/og. Run it again after collecting new notices.
// Fails when a font is missing, a title is not two lines, or text would touch the stamp.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { auditCategory, usableAnswers } from '../src/audit.ts';
import { GenRankClient } from '../src/genrank/client.ts';
import { measured, snapshot } from '../src/genrank/snapshot.ts';
import { BRAND_GROUPS } from '../src/recalls/brands.ts';
import { buildIndex, recallWordsIn } from '../src/recalls/match.ts';
import { CATEGORY_LABEL } from '../src/recalls/types.ts';
import { FRONT_KEYS } from '../src/categories.ts';
import { outOf } from '../src/stats.ts';
import { PRESETS } from '../src/views/home.ts';
import { latestWeek } from '../src/weeks.ts';
import { escape } from '../src/views/html.ts';
import { agencyOf, dotted, shorten } from '../src/views/parts.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'og');
const index = buildIndex(JSON.parse(await readFile(path.join(ROOT, 'data', 'recalls-snapshot.json'), 'utf8')));
const { records, to } = index.snapshot;
const count = (number) => `${number.toLocaleString('ko-KR')}건`;
const total = count(records.length);
const until = `${dotted(to)} 수집 기준`;
const STAMP_TYPE = { voluntary: '자발적 시정', mandatory: '강제 회수', administrative: '행정처분' };
// Red is for a recalled product. A brand that merely has notices gets the gray stamp, as on the site.
const found = (big, small = '공표 확인') => ({ tone: 'found', small, big });
const brandOnly = (big, small = '브랜드 공표') => ({ tone: 'brand', small, big });
const clear = { tone: 'clear', small: '이 표에서', big: '미발견' };
const plain = { tone: 'plain', small: '정부 공표', big: total };

const report = JSON.parse(await readFile(path.join(ROOT, 'bench', 'recall-match-report.json'), 'utf8'));
if (report.week_start !== snapshot.week_start) throw new Error('bench report and GenRank snapshot are from different weeks');
const client = new GenRankClient({
  store: { get: async () => null, put: async () => {} },
  snapshot: { read: measured, readAt: snapshot.read_at, outdated: () => false },
});
const { naming_a_brand_with_notices: naming } = report.recommendation_questions;
const week = `GenRank ${dotted(snapshot.week_start)} 주`;
const audits = [];
for (const key of FRONT_KEYS) audits.push(await auditCategory(client, index, (await client.rankings(key)).data));

const card = (file, title, evidence, stamp) => ({ file, title, evidence, stamp });
const cards = [
  card('page/home', ['AI가 추천한 물건,', '정부 리콜 공표와 대조'], `공표 짚은 답변 ${outOf(naming.warned, naming.answers)}`, plain),
  card('page/check', ['AI 답변 붙여넣으면', '문장마다 공표 도장'], '제품 일치 · 브랜드만 일치 · 미발견', plain),
  card('page/box', ['우리 집 제품 점검표', '매주 월요일 다시 대조'], '로그인 없이 주소 하나로 가족과 함께', plain),
  card('page/week', ['AI 추천과 정부 공표', '주간 대조 기록'], `${week} · 새 공표 ${latestWeek.new_notices.count}건`, plain),
  ...Object.entries(CATEGORY_LABEL).map(([key, label]) =>
    card(`category/${key}`, [label, '정부 리콜·회수 공표'], `2024년부터 ${dotted(to)}까지`, { ...plain, big: count(records.filter((record) => record.category === key).length) }),
  ),
  // Rankings change every week, so these cards say which week they count.
  ...audits.map((audit) =>
    card(`category/${audit.key}`, [audit.name, 'AI 추천과 정부 공표'], `${week} · 공표 있는 브랜드 ${audit.brands.length}곳`, audit.sameProduct.length ? found(`${audit.sameProduct.length}개`, '제품 일치') : audit.notices ? brandOnly(count(audit.notices)) : clear),
  ),
  ...audits.flatMap((audit) => audit.questions).map((result) => {
    const answers = usableAnswers(result);
    const spoke = answers.filter((answer) => recallWordsIn(answer.response_text).length).length;
    return card(`question/${result.question.slug}`, [`AI 답변 ${answers.length}건 중`, `리콜 언급 ${spoke}건`], `${week} · ${shorten(result.question.text, 14)}`, plain);
  }),
  ...PRESETS.map(({ id, name, shown }) => {
    const record = index.byId.get(id);
    return card(`recall/${id}`, [name, '정부 리콜·회수 공표'], `${dotted(record.published_date)} ${agencyOf(record)} · ${shown}`, found(STAMP_TYPE[record.recall_type]));
  }),
  ...BRAND_GROUPS.flatMap(({ key, label }) => {
    const notices = index.brands.get(key)?.notices ?? [];
    if (!notices.length) return [];
    return card(`brand/${key}`, [label, '정부 리콜·회수 공표'], `최근 공표 ${dotted(notices[0].published_date)} · ${until}`, brandOnly(count(notices.length)));
  }),
  ...Object.entries(STAMP_TYPE).map(([type, label]) =>
    card(`fallback/recall-${type}`, ['내 제품도 대상일까?', '모델명·제조번호 대조'], '공표 원문과 대상 번호를 함께 확인', found(label)),
  ),
  card('fallback/brand-found', ['이 브랜드의', '정부 리콜·회수 공표'], '대상 모델과 제조번호를 원문과 함께 확인', brandOnly('공표 있음', '정부 공표')),
  card('fallback/brand-clear', ['이 브랜드의', '정부 리콜·회수 이력'], `2024년 이후 공표 · ${until}`, clear),
  card('fallback/category', ['AI 추천 브랜드와', '정부 공표 대조'], `정부 공표 ${total}과 대조`, plain),
  card('fallback/question', ['AI가 한 말과', '정부 공표를 나란히'], `정부 공표 ${total}과 대조`, plain),
];

const CDN = 'https://cdn.jsdelivr.net';
const html = `<!doctype html><html lang="ko"><meta charset="utf-8">
<link rel="stylesheet" href="${CDN}/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css">
<style>
@font-face { font-family: "JetBrains Mono"; font-weight: 700; src: url("${CDN}/npm/@fontsource/jetbrains-mono@5.1.1/files/jetbrains-mono-latin-700-normal.woff2") format("woff2"); }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: #F2EFE7; color: #18181B; font-family: "Pretendard Variable"; word-break: keep-all; font-variant-numeric: tabular-nums; }
.card { position: absolute; left: 44px; top: 40px; width: 1112px; height: 550px; background: #FFFFFF; border: 2px solid #18181B; overflow: hidden; }
.flap { position: absolute; inset: 0 0 auto; width: 100%; height: 96px; }
.text { position: absolute; left: 50px; top: 158px; width: 710px; }
h1 { font-size: 58px; font-weight: 800; line-height: 1.22; letter-spacing: -0.03em; }
h1 span { display: block; width: max-content; }
#evidence { width: max-content; margin-top: 26px; font-size: 31px; font-weight: 600; letter-spacing: -0.01em; color: #3F3A34; }
#evidence b { font: 700 28px "JetBrains Mono", "Pretendard Variable"; letter-spacing: -0.03em; }
#stamp { position: absolute; left: 818px; top: 184px; width: 220px; height: 160px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; border: 4px double; border-radius: 4px; outline: 4px solid; outline-offset: 4px; transform: rotate(-6deg); }
#stamp small { font-size: 32px; font-weight: 700; line-height: 1.2; }
#stamp strong { font-weight: 800; line-height: 1.15; letter-spacing: -0.03em; white-space: nowrap; }
.found { color: #B93824; background: #FDF2F0; }
.brand { color: #57534E; background: #F4F1EA; }
.clear { color: #1E6B47; background: #EFF7F2; }
.plain { color: #18181B; background: #F7F4EC; }
.bar { position: absolute; inset: auto 0 0; height: 82px; padding: 0 50px; display: flex; align-items: center; justify-content: space-between; border-top: 2px solid #18181B; font-size: 25px; font-weight: 600; color: #3F3A34; }
.bar b { font-size: 31px; font-weight: 800; color: #18181B; }
</style>
<div class="card">
  <svg class="flap" viewBox="0 0 1108 96" preserveAspectRatio="none"><path d="M0 0 554 94 1108 0" fill="#F7F4EC" stroke="#D5CEC0" stroke-width="2"/></svg>
  <div class="text"><h1></h1><p id="evidence"></p></div>
  <div id="stamp"><small></small><strong></strong></div>
  <div class="bar"><span>출처: GenRank.com · 소비자24 · 국가기술표준원 · 식품안전나라</span><b>리콜 봉투</b></div>
</div></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html, { waitUntil: 'load' });
  const fonts = await page.evaluate(async () => {
    await Promise.all([document.fonts.load('800 58px "Pretendard Variable"', '가'), document.fonts.load('700 28px "JetBrains Mono"', 'A1')]);
    return ['800 58px "Pretendard Variable"', '700 28px "JetBrains Mono"'].every((font) => document.fonts.check(font)) && document.fonts.size > 1;
  });
  if (!fonts) throw new Error('Pretendard or JetBrains Mono did not load');

  await rm(OUT, { recursive: true, force: true });
  for (const { file, title, evidence, stamp } of cards) {
    const problem = await page.evaluate(({ title, evidence, stamp }) => {
      const at = (selector) => document.querySelector(selector);
      at('h1').innerHTML = title.map((line) => `<span>${line}</span>`).join('');
      at('#evidence').innerHTML = evidence;
      at('#stamp').className = stamp.tone;
      at('#stamp small').textContent = stamp.small;
      at('#stamp strong').textContent = stamp.big;
      const big = at('#stamp strong');
      let size = 60;
      do big.style.fontSize = `${size--}px`;
      while (big.offsetWidth > 190);
      const box = at('#stamp').getBoundingClientRect();
      const widest = Math.max(...[...document.querySelectorAll('h1 span, #evidence')].map((node) => node.getBoundingClientRect().width));
      if (widest > 710) return `text is ${Math.round(widest)}px wide, over 710px`;
      // The outline reaches 8px past the box.
      if (box.left - 8 < 844 || box.right + 8 > 1104) return `stamp spans ${box.left - 8} to ${box.right + 8}`;
      return null;
    }, {
      title: title.map(escape),
      // Dates, counts and model numbers in the mono face, as on the site's paper tags.
      evidence: escape(evidence).replace(/[A-Z0-9][A-Z0-9.,-]{2,}/g, '<b>$&</b>'),
      stamp,
    });
    if (problem) throw new Error(`${file}: ${problem}`);
    const target = path.join(OUT, `${file}.png`);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, await page.screenshot({ type: 'png' }));
  }
} finally {
  await browser.close();
}
console.log(`drew ${cards.length} cards at 1200x630 into public/og`);
