#!/usr/bin/env node
// Draws the 1200x630 share cards into public/og. Run it again after collecting new notices.
// Fails when a font is missing or a line would run past the card's padding.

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
import { agencyOf, dotted, icon, shorten } from '../src/views/parts.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'og');
const index = buildIndex(JSON.parse(await readFile(path.join(ROOT, 'data', 'recalls-snapshot.json'), 'utf8')));
const { records, to } = index.snapshot;
const count = (number) => `${number.toLocaleString('ko-KR')}건`;
const total = count(records.length);
const until = `${dotted(to)} 수집 기준`;
const TYPE = { voluntary: '자발적 시정', mandatory: '강제 회수', administrative: '행정처분' };
// Red is for a recalled product. A brand that merely has notices gets the gray pill, as on the site.
const found = (small, big = '공표') => ({ tone: 'found', small, big });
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

const card = (file, title, evidence, pill) => ({ file, title, evidence, pill });
const cards = [
  card('page/home', ['AI가 추천한 물건,', '정부 리콜 공표와 대조'], `공표 짚은 답변 ${outOf(naming.warned, naming.answers)}`, plain),
  card('page/check', ['AI 답변 붙여넣으면', '제품마다 공표 대조'], '일치 · 같은 브랜드 다른 제품 · 공표 없음', plain),
  card('page/box', ['우리 집 제품 점검표', '매주 월요일 다시 대조'], '로그인 없이 주소 하나로 가족과 함께', plain),
  card('page/week', ['AI 추천과 정부 공표', '주간 대조 기록'], `${week} · 새 공표 ${latestWeek.new_notices.count}건`, plain),
  ...Object.entries(CATEGORY_LABEL).map(([key, label]) =>
    card(`category/${key}`, [label, '정부 리콜·회수 공표'], `2024년부터 ${dotted(to)}까지`, { ...plain, big: count(records.filter((record) => record.category === key).length) }),
  ),
  // Rankings change every week, so these cards say which week they count.
  ...audits.map((audit) =>
    card(`category/${audit.key}`, [audit.name, 'AI 추천과 정부 공표'], `${week} · 공표 있는 브랜드 ${audit.brands.length}곳`, audit.sameProduct.length ? found('제품 일치', `${audit.sameProduct.length}개`) : audit.notices ? brandOnly(count(audit.notices)) : clear),
  ),
  ...audits.flatMap((audit) => audit.questions).map((result) => {
    const answers = usableAnswers(result);
    const spoke = answers.filter((answer) => recallWordsIn(answer.response_text).length).length;
    return card(`question/${result.question.slug}`, [`AI 답변 ${answers.length}건 중`, `리콜 언급 ${spoke}건`], `${week} · ${shorten(result.question.text, 14)}`, plain);
  }),
  ...PRESETS.map(({ id, name, shown }) => {
    const record = index.byId.get(id);
    return card(`recall/${id}`, [name, '정부 리콜·회수 공표'], `${dotted(record.published_date)} ${agencyOf(record)} · ${shown}`, found(TYPE[record.recall_type]));
  }),
  ...BRAND_GROUPS.flatMap(({ key, label }) => {
    const notices = index.brands.get(key)?.notices ?? [];
    if (!notices.length) return [];
    return card(`brand/${key}`, [label, '정부 리콜·회수 공표'], `최근 공표 ${dotted(notices[0].published_date)} · ${until}`, brandOnly(count(notices.length)));
  }),
  ...Object.entries(TYPE).map(([type, label]) =>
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
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: #F2F4F6; color: #191F28; font-family: "Pretendard Variable"; word-break: keep-all; font-variant-numeric: tabular-nums; }
.card { position: absolute; inset: 48px 48px 112px; padding: 52px 60px; background: #FFFFFF; border-radius: 24px; box-shadow: 0 2px 12px rgb(25 31 40 / 0.04); }
.mark { display: flex; align-items: center; gap: 12px; font-size: 30px; font-weight: 700; letter-spacing: -0.02em; }
.mark svg { width: 36px; height: 36px; }
h1 { margin-top: 50px; font-size: 74px; font-weight: 700; line-height: 1.24; letter-spacing: -0.035em; }
h1 span { display: block; width: max-content; }
#evidence { width: max-content; margin-top: 22px; font-size: 32px; font-weight: 500; letter-spacing: -0.01em; color: #4E5968; }
#pill { position: absolute; right: 60px; top: 46px; padding: 12px 22px; border: 2px solid; border-radius: 16px; font-size: 32px; font-weight: 700; line-height: 1.3; letter-spacing: -0.02em; white-space: nowrap; }
/* Contrast on their own ground: red 4.9, gray 6.5, green 4.9, ink 15. */
#pill.found { color: #C92434; background: #FFECEE; border-color: #FAD2D7; }
#pill.brand { color: #4E5968; background: #F2F4F6; border-color: #F2F4F6; }
#pill.clear { color: #087A52; background: #E8F8F0; border-color: #C8EBD9; }
#pill.plain { color: #191F28; background: #F2F4F6; border-color: #F2F4F6; }
.source { position: absolute; left: 108px; right: 108px; bottom: 40px; display: flex; justify-content: space-between; font-size: 25px; font-weight: 500; color: #4E5968; }
</style>
<div class="card">
  <p class="mark">${icon.envelope}리콜 봉투</p>
  <h1></h1><p id="evidence"></p>
  <p id="pill"></p>
</div>
<p class="source"><span>출처: GenRank.com · 소비자24 · 국가기술표준원 · 식품안전나라</span></p></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html, { waitUntil: 'load' });
  const fonts = await page.evaluate(async () => {
    await document.fonts.load('700 74px "Pretendard Variable"', '가');
    return document.fonts.check('700 74px "Pretendard Variable"') && document.fonts.size > 0;
  });
  if (!fonts) throw new Error('Pretendard did not load');

  await rm(OUT, { recursive: true, force: true });
  for (const { file, title, evidence, pill } of cards) {
    const problem = await page.evaluate(({ title, evidence, pill }) => {
      const at = (selector) => document.querySelector(selector);
      at('h1').innerHTML = title.map((line) => `<span>${line}</span>`).join('');
      at('#evidence').innerHTML = evidence;
      at('#pill').className = pill.tone;
      at('#pill').textContent = `${pill.small} ${pill.big}`;
      const room = at('.card').clientWidth - 120;
      const widest = Math.max(...[...document.querySelectorAll('h1 span, #evidence')].map((node) => node.getBoundingClientRect().width));
      if (widest > room) return `text is ${Math.round(widest)}px wide, over ${room}px`;
      const foot = at('.card').getBoundingClientRect().bottom - at('#evidence').getBoundingClientRect().bottom;
      return foot < 40 ? `text ends ${Math.round(foot)}px above the card's edge` : null;
    }, { title: title.map(escape), evidence: escape(evidence), pill });
    if (problem) throw new Error(`${file}: ${problem}`);
    const target = path.join(OUT, `${file}.png`);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, await page.screenshot({ type: 'png' }));
  }
} finally {
  await browser.close();
}
console.log(`drew ${cards.length} cards at 1200x630 into public/og`);
