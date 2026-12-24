#!/usr/bin/env node
// Measures the real pages at six widths and writes the numbers to docs/mobile-layout.md. Fails on sideways scroll.
// With --base=https://... it measures a deployed site instead of the local Worker.

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { auditDrawn, auditSource, PAGES, TOKENS } from './design_audit.mjs';
import { startWorker } from './local_worker.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCREENS = [[360, 800], [375, 812], [390, 844], [414, 896], [768, 1024], [1280, 800]];
const PATHS = ['/', '/?q=A1642', '/?q=ZX-90817', '/check?preset=stroller', '/check?preset=suv', '/box', '/recall/kats-10021263?model=A1642', '/brand/bugaboo',
  '/category/products-baby-strollers', '/question/lightweight-strollers-travel-ko', '/week/2026-52'];
const PLACES = [['대조하기 버튼', '[data-check-form] .button-ink'], ['첫 도장', '.struck .stamp'], ['도장 카드 저장', '.send .button-ink'], ['실측 영수증', '#evidence']];
const TYPE = [['제목', '.hero h1'], ['카드 제목', '.result h2'], ['답변 문장', '.struck .quote p'], ['도장', '.stamp b'], ['주 버튼', '[data-check-form] .button-ink'], ['영수증 숫자', '.receipt dd'], ['GenRank 원문 링크', '.origin-links a'], ['안내', '.result .fine']];

const given = process.argv.find((arg) => arg.startsWith('--base='))?.slice(7).replace(/\/$/, '');
const { base, stop } = given ? { base: given, stop: () => {} } : await startWorker(8793, 9333);
const measured = [];
let audit;
try {
  const browser = await chromium.launch();
  await Promise.all(SCREENS.map(async ([width, height], at) => {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'ko-KR' });
    let overflow = 0;
    let front;
    for (const target of PATHS) {
      await page.goto(base + target, { waitUntil: 'load' });
      await page.evaluate(() => Promise.all([document.fonts.ready, ...document.getAnimations().map((each) => each.finished.catch(() => null))]));
      if (target === '/') {
        front = await page.evaluate(([places, type]) => ({
          places: places.map(([, selector]) => {
            const { top, bottom } = document.querySelector(selector).getBoundingClientRect();
            return [Math.round(top + scrollY), Math.round(bottom + scrollY)];
          }),
          type: type.map(([, selector]) => {
            const style = getComputedStyle(document.querySelector(selector));
            return `${parseFloat(style.fontSize)} / ${Math.round(parseFloat(style.lineHeight) * 10) / 10}px, ${style.fontWeight}`;
          }),
        }), [PLACES, TYPE]);
      }
      const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      overflow = Math.max(overflow, await sideways());
      await page.evaluate(() => document.querySelectorAll('details').forEach((each) => (each.open = true)));
      overflow = Math.max(overflow, await sideways());
    }
    measured[at] = { width, height, overflow, ...front };
    await page.close();
  }));
  audit = { ...(await auditSource()), drawn: await auditDrawn(browser, base) };
  await browser.close();
} finally {
  stop();
}

const light = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)).reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0);
const onPaper = (hex) => {
  const [text, paper] = [light(hex), light('#fffdf9')];
  return ((Math.max(text, paper) + 0.05) / (Math.min(text, paper) + 0.05)).toFixed(1);
};
const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const [phone, desktop] = [measured.find(({ width }) => width === 375), measured.find(({ width }) => width === 1280)];
const inView = ({ height, places }) => (places[1][1] <= height ? '보임' : '스크롤 필요');

await writeFile(path.join(ROOT, 'docs', 'mobile-layout.md'), `# 화면 폭별 실측

\`npm run layout\`이 실제 화면을 Chromium으로 열어 재고 이 문서를 씁니다. 좌표는 첫 화면 맨 위에서 잰 CSS px이고 "위에서 아래" 순서입니다.

## 첫 화면의 핵심 행동과 결과

${table(['화면', '가로 넘침', ...PLACES.map(([name]) => name), '첫 도장이 첫 화면에'], measured.map((each) => [`${each.width}x${each.height}`, `${each.overflow}px`, ...each.places.map(([top, bottom]) => `${top}~${bottom}`), inView(each)]))}

가로 넘침은 화면 ${PATHS.length}종을 접은 상태와 모두 펼친 상태로 재어 가장 큰 값입니다: ${PATHS.map((target) => `\`${target}\``).join(', ')}

## 글자

크기 / 행간, 굵기입니다. 본문은 Pretendard, 번호와 영수증 숫자는 IBM Plex Mono입니다.

${table(['쓰는 곳', '375px', '1280px'], TYPE.map(([name], at) => [name, phone.type[at], desktop.type[at]]))}

## 색

${table(['토큰', '값', '쓰는 곳', '봉투 위 대비'], TOKENS.map(([token, value, use]) => [`\`${token}\``, `\`${value.toUpperCase()}\``, use, /ink|soft|muted/.test(token) ? `${onPaper(value)}:1` : '글자색 아님']))}

빨강은 공표에 그 제품이 있을 때만 씁니다. 다른 곳에 쓰면 \`tests/check.test.mjs\`가 실패합니다.

## 디자인 검사 결과

\`npm run design-audit\`가 스타일시트와 화면 ${PAGES.length}종의 HTML을 훑고, 같은 화면을 Chromium으로 그려 모든 요소의 계산된 스타일을 읽습니다. 하나라도 어긋나면 실패합니다. AI 답변 인용문은 원문 그대로 두므로 그림 문자 검사에서 뺍니다.

${table(['흔한 꾸밈', '찾은 수'], Object.entries(audit.counts).map(([name, count]) => [name, `${count}건`]))}

${table(['그려서 잰 값', ...audit.drawn.map(({ width }) => `${width}px`)], [
  ['읽은 글자 묶음', ...audit.drawn.map(({ texts }) => `${texts.toLocaleString('ko-KR')}개`)],
  ['가장 낮은 글자 대비', ...audit.drawn.map(({ contrast }) => `${(Math.floor(contrast * 100) / 100).toFixed(2)}:1`)],
  ['화면 옆 여백', ...audit.drawn.map(({ gutter }) => `${gutter}px`)],
  ['카드 안 여백', ...audit.drawn.map(({ padding }) => `${padding}px`)],
  ['내려받은 글꼴', ...audit.drawn.map(({ fonts }) => Object.keys(fonts).filter((font) => fonts[font]).join(', '))],
  ['어긋난 곳', ...audit.drawn.map(({ problems }) => `${problems.length}건`)],
])}

## 봉투의 규칙

- 덮개: 카드 위쪽에 접힌 선 하나. 휴대폰 30px, 그보다 넓으면 44px 깊이(\`--flap\`).
- 도장: 두 겹 테두리에 판정과 공표일(또는 공표된 품목). 모두 같은 폭의 오른쪽 칸(\`--stamp-column\`)에 서고 3도 기웁니다.
- 뜯는 선: 문장, 영수증, 보내기 칸을 나누는 점선(\`--tear\`) 한 가지.
- 640px 이하에서는 표가 줄로 바뀌고, 900px 이하에서는 답변 바로 아래에 그 답변의 공표가 놓입니다.
`);
for (const { width, overflow, places } of measured) console.log(`${width}px: overflow ${overflow}px, button ${places[0]}, first stamp ${places[1]}`);
const problems = audit.drawn.flatMap((each) => each.problems);
if (problems.length) console.error(problems.join('\n'));
if (problems.length || measured.some(({ overflow }) => overflow > 0)) process.exit(1);
