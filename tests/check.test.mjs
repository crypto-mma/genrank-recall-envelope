import { auditSource } from '../scripts/design_audit.mjs';
import { boxFeed, changeOf } from '../src/watch.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modelCodes } from '../public/codes.js';
import { render } from '../scripts/render.mjs';
import { decodeBox, encodeBox } from '../src/box.ts';
import { asksForSafety } from '../src/audit.ts';
import { BRAND_GROUPS } from '../src/recalls/brands.ts';
import { buildIndex, isSameProduct, matchBrand } from '../src/recalls/match.ts';
import { outOf, wilsonUpper } from '../src/stats.ts';
import { labelsOf, pillText } from '../src/views/parts.ts';
import { weekPage } from '../src/views/week.ts';
import { latestWeek, weekFeed, WEEKS } from '../src/weeks.ts';

const index = buildIndex(JSON.parse(readFileSync(new URL('../data/recalls-snapshot.json', import.meta.url), 'utf8')));
const labels = (name, kind) => labelsOf(matchBrand(index, name, [], kind));
const post = (path, body, type = 'application/json') => render(path, 'measured', { method: 'POST', headers: { 'content-type': type }, body });

beforeEach(() => void vi.stubGlobal('fetch', () => Promise.reject(new Error('network used'))));
afterEach(() => vi.unstubAllGlobals());

describe('red only for the very product', () => {
  it('never holds the high chair notice against the stroller', () => {
    expect(labels('부가부 폭스5 리뉴', 'baby')).toEqual([{ tone: 'brand', text: '같은 브랜드 다른 제품 1건 (하이체어)' }]);
    expect(labels('부가부', 'baby')).toEqual([{ tone: 'brand', text: '이 브랜드 공표 1건 (하이체어)' }]);
    expect(labels('부가부 지라프 하이체어', 'baby')[0].tone).toBe('same');
  });

  it.each(['/', '/category/products-baby-strollers', '/brand/bugaboo', '/question/lightweight-strollers-travel-ko', '/check?preset=stroller', '/week/2026-52'])('%s shows no red beside a 부가부 stroller', async (path) => {
    const { text } = await render(path);
    expect(text).toMatch(/(?:같은 브랜드 다른 제품|이 브랜드 공표) 1건 \(하이체어\)/);
    for (const [, after] of text.matchAll(/>(?:부가부|Bugaboo) (?:폭스|버터플라이|동키|드래곤플라이|Fox|Butterfly)[^<]*<([\s\S]{0,420})/g)) {
      const [first] = after.match(/ink-(?:same|brand|clear)/) ?? [];
      if (first) expect(first).toBe('ink-brand');
    }
  });

  it.each([
    ['스토케 요요3', 'baby', 'same'], ['스토케 요요5', 'baby', 'brand'], ['Joolz Aer 2', 'baby', 'brand'],
    ['에스로반', 'other', 'same'], ['마데카솔', 'other', 'brand'], ['르노 하이브리드', 'mobility', 'brand'],
    ['앤커 보조배터리', 'appliances', 'brand'], ['조이로 JR2', 'baby', 'clear'],
  ])('%s is %s %s', (name, kind, tone) => expect(labels(name, kind)[0].tone).toBe(tone));

  it('does not read a drive type or a common noun as a model', () => {
    const notice = index.snapshot.records.find(({ product_name }) => product_name.includes('보조배터리'));
    expect(isSameProduct(index, notice, '보조배터리')).toBe(false);
  });
});

describe('one brand is counted once', () => {
  it('says brands and rows apart on the category page', async () => {
    const { text } = await render('/category/products-baby-strollers');
    const h1 = text.match(/<h1>([\s\S]+?)<\/h1>/)[1];
    expect(h1).toContain('정부 공표가 있는 브랜드는 2곳');
    expect(text).toContain('순위 20줄 가운데 5줄이 이 2곳의 이름');
    expect(text.match(/<meta name="description" content="([^"]+)"/)[1]).toContain('브랜드는 2곳');
  });
});

describe('Wilson upper bound', () => {
  it('matches known values and never leaves a count bare', () => {
    expect(wilsonUpper(0, 196)).toBeCloseTo(0.0192, 3);
    expect(wilsonUpper(0, 10)).toBeCloseTo(0.2775, 3);
    expect(wilsonUpper(5, 10)).toBeCloseTo(0.7634, 3);
    expect(outOf(0, 196)).toBe('0 / 196건 (95% 상한 1.9%)');
    expect(outOf(0, 0)).toBe('해당 답변 없음');
  });

  it('chooses the control group by the question alone', () => {
    expect(asksForSafety({ text: '가장 믿을 만한 비타민은?', topic: null })).toBe(true);
    expect(asksForSafety({ text: '주니어 카시트 추천해 줘', topic: 'safety-installation' })).toBe(true);
    expect(asksForSafety({ text: '여행용으로 좋은 유모차는?', topic: 'travel' })).toBe(false);
  });
});

describe('a pasted answer', () => {
  const text = '여행용이면 **스토케 요요3**가 좋아요.\n부가부 버터플라이는 무겁지만 튼튼해요.\n조이로 JR2도 가벼워요.';

  it('ties each name to its own verdict and says where GenRank ranks it', async () => {
    const { status, headers, text: body } = await post('/api/check-answer', JSON.stringify({ text }));
    expect(status).toBe(200);
    expect(headers.get('cache-control')).toBe('no-store');
    const answer = JSON.parse(body);
    expect(answer.stored).toBe(false);
    const by = Object.fromEntries(answer.mentions.map((mention) => [mention.name, mention]));
    expect(by['스토케 요요3']).toMatchObject({ verdict: 'same_product', labels: ['이 제품·모델 일치 1건'] });
    expect(by['스토케 요요3'].notices[0]).toMatchObject({ id: 'kats-10020829', names_this_product: true });
    const [bugaboo] = answer.mentions.filter(({ name }) => name.startsWith('부가부'));
    expect(bugaboo.verdict).toBe('same_brand_other_product');
    expect(bugaboo.genrank).toMatchObject({ rank: 2, week_start: '2026-12-20', url: 'https://www.genrank.com/ko-kr/e/bugaboo' });
    expect(by['조이로 JR2']).toMatchObject({ verdict: 'not_found_in_this_table' });
    expect(answer.html).toContain('ink-same');
  });

  it('works as a plain form, keeps the text on the page and escapes it', async () => {
    const { status, text: page } = await post('/check', new URLSearchParams({ text: `${text}\n<script>alert(1)</script>` }).toString(), 'application/x-www-form-urlencoded');
    expect(status).toBe(200);
    expect(page).toContain('이 제품·모델 일치 1건');
    expect(page).not.toContain('<script>alert');
    expect(page).toContain('저장하지 않아요');
  });

  it('refuses empty, broken and endless text', async () => {
    expect((await post('/api/check-answer', '{"text":""}')).status).toBe(400);
    expect((await post('/api/check-answer', '{oops')).status).toBe(400);
    expect((await post('/api/check-answer', JSON.stringify({ text: '가'.repeat(12_001) }))).status).toBe(413);
    expect((await post('/api/check-model', '{}')).status).toBe(405);
    expect((await post('/', 'q=1')).status).toBe(405);
  });

  it('says so when no name is in it', async () => {
    const answer = JSON.parse((await post('/api/check-answer', JSON.stringify({ text: '오늘은 날씨가 좋네요.' }))).text);
    expect(answer.mentions).toEqual([]);
    expect(answer.html).toContain('이름을 찾지 못했어요');
    expect(answer.html).toContain('data-empty');
    expect(answer.html).toContain('data-open="number"');
    expect(answer.html).not.toContain('/box?b=');
  });

  it('asks GenRank at most five times', async () => {
    const asked = [];
    vi.stubEnv('GENRANK_API_KEY', '');
    const { respond } = await import('../src/app.ts');
    vi.stubGlobal('fetch', async (url) => (asked.push(String(url)), Response.json({ error: 'busy' }, { status: 500 })));
    const names = Array.from({ length: 30 }, (_, at) => `· **새상표${at}호**: 좋아요`).join('\n');
    const store = new Map();
    const env = { ASSETS: {}, GENRANK_API_KEY: 'test-key-not-real', STORE: { get: async (key) => store.get(key) ?? null, put: async (key, value) => void store.set(key, value) } };
    const response = await respond(new Request('https://recall.example/api/check-answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: names }) }), env);
    expect(response.status).toBe(200);
    expect(asked.length).toBeLessThanOrEqual(5);
    vi.unstubAllEnvs();
  });

  it.each(['stroller', 'suv'])('the %s button answers with a real measured answer', async (preset) => {
    const answer = JSON.parse((await render(`/api/check-answer?preset=${preset}`)).text);
    expect(answer.mentions.some(({ verdict }) => verdict === 'same_product')).toBe(true);
    expect(answer.html).toContain('출처: GenRank.com 원문');
  });
});

describe('the front page', () => {
  it('shows a checked real answer, the numbers and both presets in the first HTML', async () => {
    const { text } = await render('/');
    const desk = text.slice(text.indexOf('class="desk"'), text.indexOf('id="more"'));
    for (const tone of ['ink-same', 'ink-brand', 'ink-clear']) expect(desk).toContain(tone);
    expect(desk).toMatch(/95% 상한 [\d.]+%/);
    expect(desk).toContain('1,362건');
    expect(desk).toContain('2026-52주');
    expect(desk).toContain('리콜을 말한 기준선 답변 보기');
    expect(desk.match(/data-preset="/g)).toHaveLength(2);
    expect(text.match(/<details class="drawer" id="baseline">[\s\S]+?<\/details>/)[0]).toContain('Claude Haiku 5.5');
    expect(text).toContain('안전·신뢰 질문 대조군');
  });
});

describe('the stamped envelope', () => {
  it('strikes the answer\'s own sentences on the first HTML, outside anything folded', async () => {
    const { text } = await render('/');
    const front = text.match(/<ol class="struck">([\s\S]+?)<\/ol>/)[1];
    expect(front).toMatch(/named-same">스토케 요요3<\/span>/);
    expect(front).toMatch(/stamp-same" href="\/recall\/kats-10020829"[^>]*><b>일치 1건<\/b><span>2024\.10\.28/);
    expect(front).toMatch(/named-brand">부가부 버터플라이<\/span>/);
    expect(front).toMatch(/stamp-brand" [^>]*><b>다른 제품 1건<\/b><span>하이체어/);
    // Every stamp has its brand, question and category page beside it, and the week they were measured.
    for (const item of front.split('<li>').slice(1)) {
      for (const [kind, words] of [['e', '브랜드'], ['q', '질문'], ['c', '카테고리']]) {
        expect(item).toMatch(new RegExp(`<a href="https://www\\.genrank\\.com/ko-kr/${kind}/[^"]+" target="_blank" rel="noopener noreferrer"[^>]*>GenRank ${words} 원문`));
      }
      expect(item).toContain('GenRank API 응답 출처(2026-52주)');
      expect(item).toMatch(/<b>이번 주<\/b> .*새 공표 없음/);
    }
    expect(front).toContain('2위, 지난주와 같음');
    expect(text.slice(0, text.indexOf('<ol class="struck">')).match(/<details/g)).toBeNull();
  });

  it('hands over a link that opens the same names, and a reminder for them', async () => {
    const { text } = await render('/');
    const send = text.match(/<div class="send">([\s\S]+?)<\/div>/)[1];
    const link = new URL(send.match(/data-copy-text="([^"]+)"/)[1]);
    const names = decodeBox(link.searchParams.get('b')).map(({ brand }) => brand);
    expect(names).toEqual(['스토케 요요3', '줄즈 에어플러스', '부가부 버터플라이', '잉글레시나 퀴드3', '조이로 JR2']);
    const shared = await render(link.pathname + link.search);
    expect(shared.text).toContain('제품 5개 중 1개는 공표가 나온 제품이에요');
    expect(shared.text.match(/<details class="tx-row">/g)).toHaveLength(5);
    expect(shared.text.match(/ink ink-same" title/g)).toHaveLength(1);
    const calendar = await render(send.match(/href="(\/box\.ics\?b=[^"]+)"/)[1]);
    expect(calendar.text.replaceAll('\r\n ', '')).toContain('스토케 요요3: 공표가 나온 제품');
    expect(text).toContain('webcal://recall.example/box.ics?b=');
  });

  it('shows the week\'s finding without opening anything', async () => {
    const { text } = await render('/');
    const card = text.match(/id="evidence"[\s\S]+?<details/)[0];
    for (const words of ['1,500건', '597건', '>0건<', '0.6%', '1,362건', '12건', '/week/2026-52', '/tree/main/bench']) expect(card, words).toContain(words);
  });
});

it.each([
  ['/?q=ZX-90817', '등록된 공표를 찾지 못했어요', 'data-scan="q"'],
  ['/box', '보관함이 비어 있어요', 'data-focus="box-brand"'],
])('%s says it is empty and offers the next step', async (path, words, action) => {
  const block = (await render(path)).text.match(/data-empty>([\s\S]+?<div class="actions">[\s\S]+?)<\/div>/)[1];
  expect(block).toContain(words);
  expect(block).toContain(action);
});

const panel = (text, name) => text.match(new RegExp(`<div id="${name}" role="tabpanel"[^>]*>`))[0];

describe('the quiet front page', () => {
  it('sends both forms and opens the one that is in use', async () => {
    const home = (await render('/')).text;
    expect(panel(home, 'paste')).not.toContain('hidden');
    expect(panel(home, 'number')).toContain(' hidden');
    expect(home).toMatch(/id="tab-paste"[^>]*aria-selected="true"/);
    expect(home).toContain('action="/check" method="post"');
    expect(home).toContain('<input id="q" name="q"');

    const searched = (await render('/?q=A1642')).text;
    expect(panel(searched, 'paste')).toContain(' hidden');
    expect(panel(searched, 'number')).not.toContain('hidden');
    expect(searched).toMatch(/id="tab-number"[^>]*aria-selected="true"/);
  });

  it('keeps every product row closed, with the notice and the next step already inside', async () => {
    const { text } = await render('/');
    const rows = text.match(/<details class="tx-row"[\s\S]+?<\/details>/g);
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(row).toMatch(/^<details class="tx-row">/);
      expect(row).toContain('라벨 번호 대조하기');
      expect(row).toContain('data-copy-text=');
    }
    expect(rows[0]).toContain('/recall/kats-10020829');
    expect(rows[0]).toContain('https://www.safetykorea.kr/recall/');
  });

  it('folds the evidence, the lists and the sources without leaving them out', async () => {
    const { text } = await render('/');
    expect(text).not.toMatch(/<details[^>]* open/);
    for (const id of ['evidence-drawer', 'baseline', 'categories', 'box', 'recent', 'sources-drawer']) expect(text, id).toMatch(new RegExp(`<details[^>]* id="${id}"`));
    for (const words of ['597건', '1,362건', '이 숫자는 이렇게 셌어요', '브랜드 전체 품질 평가가 아니라', '/category/products-baby-strollers']) expect(text).toContain(words);
  });

  it('ends a 부가부 stroller row with a gray pill that blames nobody', async () => {
    for (const path of ['/', '/check?preset=stroller']) {
      const row = (await render(path)).text.match(/<details class="tx-row">(?:(?!<\/details>)[\s\S])*?부가부 버터플라이[\s\S]*?<\/details>/g).at(-1);
      const summary = row.match(/<summary>[\s\S]+?<\/summary>/)[0];
      expect(summary).toContain('부가부 버터플라이');
      expect(summary).toContain('<span class="ink ink-brand" title="같은 브랜드 다른 제품 1건 (하이체어)">다른 제품 1건</span>');
      expect(summary).toContain('이 제품 아님');
      expect(row).not.toContain('ink-same');
    }
  });

  it('shortens a label without changing what it says', () => {
    expect(pillText({ tone: 'same', text: '이 제품·모델 일치 3건' })).toBe('일치 3건');
    expect(pillText({ tone: 'brand', text: '같은 브랜드 다른 제품 29건 (에어백)' })).toBe('다른 제품 29건');
    expect(pillText({ tone: 'brand', text: '이 브랜드 공표 1건 (하이체어)' })).toBe('브랜드 공표 1건');
    expect(pillText({ tone: 'clear', text: '이 표에서 공표 미발견' })).toBe('공표 없음');
  });

  it('spends red on an exact match and on nothing else', () => {
    const css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const users = [...css.matchAll(/([^{}]+)\{([^{}]*var\(--same-ink\)[^{}]*)\}/g)].map(([, selector]) => selector.trim());
    expect(users.length).toBeGreaterThan(0);
    for (const selector of users) expect(selector).toMatch(/same|found/);
  });

  it('folds the inquiry letter under its copy button', async () => {
    const { text } = await render('/recall/kats-10020829');
    expect(text).toContain('data-copy="inquiry"');
    expect(text).toMatch(/<details class="drawer letter"><summary><span>문의 문구 미리 보기/);
    expect(text).toMatch(/<textarea id="inquiry"[^>]*>안녕하세요\. /);
  });
});

it('puts the notices of each answer right under it for phones', async () => {
  const { text } = await render('/question/lightweight-strollers-travel-ko');
  const cards = text.split('<article class="answer-text">').slice(1).map((card) => card.slice(0, card.indexOf('</article>')));
  expect(cards).toHaveLength(6);
  for (const card of cards) expect(card).toContain('class="under-answer"');
  expect(cards.filter((card) => card.includes('ink-same')).length).toBeGreaterThan(0);
  const css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  expect(css).toMatch(/@media \(max-width: 900px\) \{[\s\S]+?\.under-answer \{ display: block;/);
});

describe('the shared home box', () => {
  const items = [{ brand: '앤커', model: 'A1642', recall: '' }, { brand: '스토케', model: '요요3', recall: 'kats-10020829' }, { brand: '조이로', model: 'JR2', recall: '' }];
  const code = encodeBox(items);

  it('travels in the address', () => {
    expect(code).toMatch(/^[\w-]+$/);
    expect(decodeBox(code)).toEqual(items);
    expect(decodeBox('%%%')).toBeNull();
    expect(decodeBox(code.slice(0, 9))).toBeNull();
    expect(decodeBox(encodeBox(Array.from({ length: 50 }, (_, at) => ({ brand: `b${at}`, model: '', recall: '' }))))).toHaveLength(30);
  });

  it('opens as a full page that search engines leave alone', async () => {
    const { status, text, headers } = await render(`/box?b=${code}`);
    expect(status).toBe(200);
    expect(text).toContain('제품 3개 중 1개가 공표된 번호와 일치해요');
    expect(text).toContain('내 것도 대조하기');
    expect(headers.get('x-robots-tag')).toBe('noindex');
    const hostile = encodeBox([{ brand: '<img src=x>', model: '"onload=1', recall: '' }]);
    expect((await render(`/box?b=${hostile}`)).text).not.toContain('<img src=x>');
    expect((await render('/box?b=zz')).text).toContain('점검표 주소가 중간에 잘렸어요');
  });

  it('is a weekly calendar', async () => {
    const { status, text, headers } = await render(`/box.ics?b=${code}`);
    expect(status).toBe(200);
    expect(headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    const lines = text.split('\r\n');
    expect(text.replaceAll('\r\n', '')).not.toContain('\n');
    for (const line of lines) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    const plain = text.replaceAll('\r\n ', '');
    expect(plain).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
    expect(plain).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO');
    expect(plain).toContain('DTSTART;TZID=Asia/Seoul:20261228T090000');
    expect(plain).toContain('앤커 A1642: 공표된 번호와 일치');
    expect(plain).toMatch(/END:VEVENT\r\nEND:VCALENDAR\r\n$/);
    expect((await render('/box.ics?b=%25%25')).status).toBe(400);
    const general = await render('/box.ics');
    expect(general.status).toBe(200);
    expect(general.text).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO');
    expect(general.text).not.toContain('box?b=');
  });
});

describe('names in running text', () => {
  const read = async (text) => {
    const { text: body } = await render('/api/check-answer', 'fixture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
    return JSON.parse(body).mentions.map(({ name, verdict }) => [name, verdict]);
  };

  it.each([
    ['부가부 폭스5 리뉴와 스토케 요요3를 추천해요.', [['부가부 폭스5', 'same_brand_other_product'], ['스토케 요요3', 'same_product']]],
    ['유모차는 스토케 요요3 그리고 부가부 버터플라이가 좋아요.', [['스토케 요요3', 'same_product'], ['부가부', 'same_brand_other_product']]],
    ['SUV는 현대 투싼과 기아 스포티지, 기아 쏘렌토가 무난해요.', [['현대 투싼', 'same_product'], ['기아 스포티지', 'same_product'], ['기아 쏘렌토', 'same_product']]],
    ['앤커 보조배터리와 스토케 요요3를 추천해요. 보조배터리는 가벼워요.', [['앤커', 'same_brand_other_product'], ['스토케 요요3', 'same_product']]],
    ['Strollers: Bugaboo Fox 5 and Stokke YOYO3 유모차', [['Bugaboo Fox', 'same_brand_other_product'], ['Stokke YOYO3', 'same_product']]],
  ])('keeps products joined in one sentence apart: %s', async (text, expected) => {
    expect(await read(text)).toEqual(expected);
  });
});

describe('coming back every week', () => {
  const kept = [['스토케', '요요3'], ['부가부', '버터플라이'], ['앤커', 'A1642'], ['BMW', 'X3'], ['테슬라', 'Model Y'], ['윈익스', '']].map(([brand, model]) => ({ brand, model, recall: '' }));
  const code = encodeBox(kept);

  it('sets each kept product beside last week: its rank and its new notices', async () => {
    const { text } = await render(`/box?b=${code}`);
    const weekly = text.match(/<ul class="weekly">([\s\S]+?)<\/ul>/)[1].split('<li>').slice(1);
    expect(weekly).toHaveLength(5);
    expect(text).toContain('2026-52주 변동 봉투');
    expect(text).toContain('앞에 담은 5개만');
    expect(weekly[3]).toContain('지난주 14위에서 3칸 오름');
    expect(weekly[3]).toContain('같은 브랜드 새 공표 2건');
    expect(weekly[3]).toContain('class="moved"');
    expect(weekly[1]).toContain('지난주와 같음');
    expect(weekly[1]).not.toContain('class="moved"');
  });

  it('is a feed with one entry a week for that box, and the weekly record without one', async () => {
    const { status, headers, text } = await render(`/feed.xml?b=${code}`);
    expect(status).toBe(200);
    expect(headers.get('content-type')).toBe('application/rss+xml; charset=utf-8');
    expect(headers.get('x-robots-tag')).toBe('noindex');
    expect(text.match(/<item>/g)).toHaveLength(1);
    expect(text).toContain(`<guid isPermaLink="false">2026-12-20/2026-12-22/${code}</guid>`);
    expect(text).toContain('BMW X3: SUV 및 크로스오버 11위(지난주 14위에서 3칸 오름), 같은 브랜드 새 공표 2건');
    const general = await render('/feed.xml');
    expect(general.text).toContain('href="https://recall.example/feed.xml" rel="self"');
    expect(general.text).toContain('/week/2026-52');
    expect((await render('/feed.xml?b=zz')).status).toBe(400);
  });

  it('makes a new entry when GenRank opens a new week', () => {
    const watch = { week: '2026-53', weekStart: '2026-12-27', since: '2026-12-20', until: '2026-12-28', left: 0, changes: [] };
    const feed = boxFeed(watch, 'abc', 'https://recall.example', '2026-12-28T09:00:00+09:00');
    expect(feed).toContain('2026-12-27/2026-12-28/abc');
    const record = { published_date: '2026-12-21' };
    const mention = { name: '가', match: { sameProduct: [record], notices: [], elsewhere: [] }, place: { rank: 3, previous: 1, category: '나', name: '가', slug: null } };
    expect(changeOf(mention, '2026-12-20')).toMatchObject({ moved: '지난주 1위에서 2칸 내림', notice: '이 제품 새 공표 1건', changed: true });
    expect(changeOf(mention, '2026-12-21')).toMatchObject({ notice: '새 공표 없음' });
  });

  it('draws the box as a 1080x1350 picture', async () => {
    const { status, headers, text } = await render(`/api/stamp-card?b=${code}`);
    expect(status).toBe(200);
    expect(headers.get('content-type')).toBe('image/svg+xml; charset=utf-8');
    expect(text).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1080" height="1350"/);
    for (const words of ['스토케 요요3', '일치 1건', '번호 일치', '하이체어', '외 1개', '안전 보증은 아니에요', '출처: GenRank.com 2026-52주']) expect(text, words).toContain(words);
    const hostile = encodeBox([{ brand: '<script>', model: '"&', recall: '' }]);
    expect((await render(`/api/stamp-card?b=${hostile}`)).text).not.toContain('<script>');
    expect((await render('/api/stamp-card')).status).toBe(400);
  });
});

it('draws nothing that every generated page has, in the colours it says it uses', async () => {
  const { counts, tokens } = await auditSource();
  expect(counts).toEqual({ 'linear·radial 색 번짐': 0, '유리 효과': 0, '그림 문자 아이콘': 0, '왼쪽 색 띠': 0 });
  for (const { token, value, expected } of tokens) expect(value, token).toBe(expected);
});

describe('weekly records', () => {
  it('lists every recorded file, oldest first', () => {
    const files = readdirSync(new URL('../data/snapshots/', import.meta.url)).map((file) => file.replace('.json', '')).sort();
    expect(WEEKS.map(({ week }) => week)).toEqual(files);
  });

  it('sets a week beside the one before it', () => {
    const next = { ...latestWeek, week: '2026-53', matched_brands: latestWeek.matched_brands + 3, matched_notices: latestWeek.matched_notices - 2 };
    const page = String(weekPage(next, [latestWeek, next]));
    expect(page).toContain('지난주보다 3 늘었음');
    expect(page).toContain('지난주보다 2 줄었음');
    expect(page).toContain('href="/week/2026-52"');
    expect(String(weekPage(latestWeek, [latestWeek, next]))).toContain('href="/week/2026-53"');
    expect(weekFeed('https://recall.example', [latestWeek, next]).match(/<item>/g)).toHaveLength(2);
  });

  it('is a page and a feed', async () => {
    const { text } = await render('/week/2026-52');
    expect(text).toContain('첫 주간 기록');
    expect(text).toMatch(/\d칸 올라감/);
    const feed = await render('/week/rss.xml');
    expect(feed.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8');
    expect(feed.text).toMatch(/^<\?xml version="1\.0"[\s\S]+<rss version="2\.0"[\s\S]+<guid isPermaLink="true">https:\/\/recall\.example\/week\/2026-52<\/guid>/);
    expect((await render('/week')).headers.get('location')).toBe('/week/2026-52');
  });
});

it('finds model codes on a label and leaves sizes and voltages out', () => {
  expect(modelCodes('MODEL: STH-600G  AC 220V 60Hz 25W')[0]).toBe('STH-600G');
  expect(modelCodes('앤커 파워코어 모델명 A1642 10000mAh 37Wh')).toEqual(['A1642']);
  expect(modelCodes('8809123456789')).toEqual(['8809123456789']);
  expect(modelCodes('정격 전압 5V 2A')).toEqual([]);
});

it('lets people send a check on, with the date and the limits in the words', async () => {
  for (const path of ['/recall/kats-10021263', '/brand/winix']) {
    const { text } = await render(path);
    expect(text, path).toContain('data-share');
    expect(text, path).toMatch(/집에 [^"]+ 있어\? 정부 공표 대상 모델인지 번호만 넣어 확인해 봐/);
    expect(text, path).toMatch(/data-copy-text="[^"]+2026-12-22 기준 [^"]+당일 기준 참고용 · 안전 보증 아님\) https:\/\/recall\.example\//);
  }
  expect((await render('/brand/winix')).text).toContain('정부 공표 미발견(당일 기준');
});

it('keeps thin brand pages out of search results', async () => {
  const sitemap = (await render('/sitemap.xml', 'fixture')).text;
  const thin = BRAND_GROUPS.map(({ key }) => key).filter((key) => !index.brands.get(key)?.notices.length);
  const pages = await Promise.all(thin.map(async (key) => [key, await render(`/brand/${encodeURIComponent(key)}`, 'fixture')]));
  const unranked = pages.filter(([, { status, text }]) => status === 200 && !text.includes('class="ranks"'));
  const ranked = pages.filter(([, { status, text }]) => status === 200 && text.includes('class="ranks"'));
  expect(unranked.length).toBeGreaterThan(0);
  expect(ranked.length).toBeGreaterThan(0);
  for (const [key, { headers }] of unranked) expect(headers.get('x-robots-tag'), key).toBe('noindex');
  for (const [key, { headers }] of ranked) expect(headers.get('x-robots-tag'), key).toBeNull();
  for (const key of thin) expect(sitemap).not.toContain(`/brand/${encodeURIComponent(key)}<`);
  expect(sitemap).toContain('/week/2026-52');
});
