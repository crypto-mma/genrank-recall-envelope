#!/usr/bin/env node
// Collects 2024-2026 recall notices from Korean government portals over plain public HTTP,
// then writes data/recalls-snapshot.json and data/recalls-kv-bulk.json.
//
//   node scripts/collect_recalls.mjs                fetch what the local cache lacks, then build
//   node scripts/collect_recalls.mjs --build-only   rebuild the data files from the cache
//   node scripts/collect_recalls.mjs --source=food  fetch one source (consumer24 | kats | food)
//
// No CAPTCHA, login or key is involved. Portals whose robots.txt refuses crawlers are not read.

import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'recalls');
const UA = 'Mozilla/5.0 (compatible; recall-envelope-collector/1.0)';
const FROM = '2024-01-01';
const CONCURRENCY = 3;
const GAP_MS = 120;

const kstDate = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const kstNow = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Consumer24 class code -> the portal's own menu number, so links open under the right menu.
export const CONSUMER24_CLASSES = {
  '0101': { menu: 621, label: '공산품' },
  '0301': { menu: 629, label: '자동차' },
  '0201': { menu: 622, label: '식품' },
  '0203': { menu: 623, label: '축산물' },
  '0204': { menu: 624, label: '의약품' },
  '0205': { menu: 625, label: '의약외품' },
  '0206': { menu: 627, label: '화장품' },
  '0207': { menu: 626, label: '의료기기' },
  '0208': { menu: 781, label: '위생용품' },
  '0401': { menu: 628, label: '생활화학제품' },
  '0403': { menu: 630, label: '먹는물' },
  '0405': { menu: 1020, label: '생활방사선제품' },
};
const consumer24 = (menu, page) => `https://www.consumer.go.kr/user/ftc/consumer/recallInfo/${menu}/${page}`;

async function request(url, init = {}, attempt = 1) {
  try {
    const response = await fetch(url, {
      ...init,
      headers: { 'user-agent': UA, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } catch (error) {
    if (attempt >= 4) throw new Error(`${url}: ${error.message}`);
    await sleep(attempt * 2000);
    return request(url, init, attempt + 1);
  }
}

async function pool(items, worker) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length) {
        await worker(queue.shift());
        await sleep(GAP_MS);
      }
    }),
  );
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', middot: '·', '#39': "'", '#34': '"' };
const decode = (text) =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name) => {
    if (ENTITIES[name]) return ENTITIES[name];
    if (/^#x/i.test(name)) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name[0] === '#') return String.fromCodePoint(Number(name.slice(1)));
    return whole;
  });
// Some portals escape their own markup, so tags are stripped again after decoding.
const text = (html = '') =>
  decode(decode(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')))
    .replace(/<\/?(p|br|div|span|b|strong|font|li|ul)\b[^>]*>/gi, ' ')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim();

class JsonLines {
  constructor(name) {
    this.file = path.join(CACHE, `${name}.jsonl`);
  }
  async load() {
    if (!existsSync(this.file)) return new Map();
    const lines = (await readFile(this.file, 'utf8')).split('\n').filter(Boolean);
    return new Map(lines.map((line) => JSON.parse(line)).map((row) => [row.id, row]));
  }
  add(row) {
    return appendFile(this.file, JSON.stringify(row) + '\n');
  }
}

export function parseConsumer24List(html) {
  const total = Number(html.match(/전체\s*<span class="textPrimary">([\d,]+)/)?.[1].replaceAll(',', '') ?? NaN);
  const items = [...html.matchAll(/<li class="structured-item">([\s\S]*?)상세 보기<\/a>/g)].map(([, block]) => {
    const value = (key) => {
      const found = block.match(
        new RegExp(`<strong class="key">${key}</strong>\\s*<span class="value">([\\s\\S]*?)</span>`),
      );
      const cleaned = text(found?.[1]);
      return cleaned === '-' ? '' : cleaned;
    };
    return {
      id: block.match(/fnDetail\('([^']+)/)?.[1],
      title: text(block.match(/<p class="c-tit">([\s\S]*?)<\/p>/)?.[1]).replace(/^새글\s*/, ''),
      company: value('사업자명'),
      period: value('리콜공표일'),
      origin: value('출처'),
      barcode: value('표준바코드'),
    };
  });
  return { total, items };
}

export function parseConsumer24Detail(html) {
  const start = html.indexOf('class="productName"');
  if (start < 0) throw new Error('consumer24 detail: product block not found');
  const block = html.slice(start, html.indexOf('tab_product_01', start));
  const fields = {};
  for (const [, key, value] of block.matchAll(
    /<strong class="key">([\s\S]*?)<\/strong>\s*<span class="value">([\s\S]*?)<\/span>/g,
  )) {
    fields[text(key).replace(/\s+/g, '')] = text(value);
  }
  return fields;
}

export function parseKatsList(html) {
  const rows = [...html.matchAll(/<tr style="cursor: pointer" onclick="goDetail\('(\d+)'\)">([\s\S]*?)<\/tr>/g)];
  return {
    lastPage: Number(html.match(/goPage\((\d+)\)" title="마지막/)?.[1] ?? 0),
    items: rows.map(([, id, row]) => {
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => text(cell[1]));
      return {
        id,
        title: cells[2],
        model: cells[3],
        company: cells[4],
        kind: cells[5],
        barcode: cells[6],
        date: cells[7],
      };
    }),
  };
}

export function parseKatsDetail(html) {
  const start = html.indexOf('리콜 공표문');
  const table = html.slice(start, html.indexOf('</table>', start));
  const cells = [...table.matchAll(/<(TH|TD)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(([, tag, body]) => ({
    head: tag.toUpperCase() === 'TH',
    body: text(body),
  }));
  const fields = {};
  cells.forEach((cell, index) => {
    const next = cells[index + 1];
    if (cell.head && next && !next.head) fields[cell.body.replace(/\s+/g, '')] = next.body;
  });
  const kindAt = cells.findIndex((cell) => cell.body.replace(/\s+/g, '') === '조치구분');
  if (kindAt >= 0) fields['조치구분'] = cells[kindAt + 1]?.body.replace(/\s+/g, ' ');
  return fields;
}

// Rows that share a date can repeat or vanish at a page break, so differing page sizes are read until none is missing.
export async function listAll(read, keep) {
  const seen = new Set();
  let total = Infinity;
  for (const size of [300, 270, 230, 190]) {
    for (let page = 1; page === 1 || (page - 1) * size < total; page++) {
      const result = await read(page, size);
      total = result.total;
      result.items.forEach((item) => {
        seen.add(item.id);
        keep(item);
      });
    }
    if (seen.size >= total) break;
  }
  return total;
}

async function collectConsumer24() {
  const listing = new Map();
  const expected = {};
  await pool(Object.entries(CONSUMER24_CLASSES), async ([code, { menu }]) => {
    const read = async (page, size) => {
      const query = new URLSearchParams({
        hbrdSe: '1',
        searchCondition1: code,
        searchCondition3Fr: FROM,
        page: String(page),
        row: String(size),
      });
      return parseConsumer24List(await request(`${consumer24(menu, 'selectRecallInfoInternalList.do')}?${query}`));
    };
    expected[code] = await listAll(read, (item) => listing.set(item.id, { ...item, code }));
  });
  const wanted = Object.values(expected).reduce((sum, count) => sum + count, 0);
  console.log(`[consumer24] listed ${listing.size} of ${wanted}`, JSON.stringify(expected));
  await writeFile(
    path.join(CACHE, 'consumer24-list.json'),
    JSON.stringify({ collected_at_kst: kstNow(), expected, items: [...listing.values()] }),
  );

  if (process.argv.includes('--list-only')) return;

  const details = new JsonLines('consumer24-detail');
  const have = await details.load();
  // Every KATS notice relayed here is read from KATS itself, where the brand has its own field.
  const order = ['0206', '0205', '0208', '0405', '0301', '0101', '0401', '0204'];
  const todo = [...listing.values()]
    .filter((item) => !have.has(item.id) && item.origin !== '국가기술표준원')
    .sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  let done = 0;
  await pool(todo, async (item) => {
    const { menu } = CONSUMER24_CLASSES[item.code];
    const html = await request(`${consumer24(menu, 'selectRecallInfoInternalDetail.do')}?recallSn=${item.id}`);
    await details.add({ id: item.id, collected_at_kst: kstNow(), fields: parseConsumer24Detail(html) });
    if (++done % 100 === 0) console.log(`[consumer24] detail ${done}/${todo.length}`);
  });
  console.log(`[consumer24] detail complete (${have.size + done})`);
}

async function collectKats() {
  const listing = new Map();
  const list = (page) =>
    request('https://www.safetykorea.kr/recall/recallBoard', {
      method: 'POST',
      body: new URLSearchParams({
        selectedOption: '6',
        startDate: FROM.replaceAll('-', ''),
        endDate: kstDate().replaceAll('-', ''),
        pageNo: String(page),
      }),
    });
  const first = parseKatsList(await list(0));
  first.items.forEach((item) => listing.set(item.id, item));
  await pool(
    Array.from({ length: first.lastPage }, (_, index) => index + 1),
    async (page) => parseKatsList(await list(page)).items.forEach((item) => listing.set(item.id, item)),
  );
  console.log(`[kats] listed ${listing.size}`);
  await writeFile(
    path.join(CACHE, 'kats-list.json'),
    JSON.stringify({ collected_at_kst: kstNow(), items: [...listing.values()] }),
  );
  const details = new JsonLines('kats-detail');
  const have = await details.load();
  const todo = [...listing.keys()].filter((id) => !have.has(id));
  await pool(todo, async (id) => {
    const html = await request(`https://www.safetykorea.kr/recall/ajax/recallBoard?recallUid=${id}`);
    await details.add({ id, collected_at_kst: kstNow(), fields: parseKatsDetail(html) });
  });
  console.log(`[kats] detail complete (${have.size + todo.length})`);
}

export function parseFoodDetail(html) {
  const pairs = [...html.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)];
  return Object.fromEntries(pairs.map(([, key, value]) => [text(key).replace(/\s+/g, ''), text(value)]));
}

async function collectFood() {
  const page = async (index) =>
    JSON.parse(
      await request('https://www.foodsafetykorea.go.kr/portal/fooddanger/searchSuspensionList.do', {
        method: 'POST',
        headers: { 'x-requested-with': 'XMLHttpRequest' },
        body: new URLSearchParams({
          menu_no: '2713',
          menu_grp: 'MENU_NEW02',
          search_type: '01',
          search_keyword: '',
          show_cnt: '60',
          start_idx: String(index),
        }),
      }),
    );
  const first = await page(1);
  const rows = [...first.list];
  for (let index = 2; index <= Math.ceil(first.total_cnt / 60); index++) {
    rows.push(...(await page(index)).list);
    await sleep(GAP_MS);
  }
  const items = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value)));
  console.log(`[food] listed ${items.length} of ${first.total_cnt}`);
  await writeFile(path.join(CACHE, 'food-list.json'), JSON.stringify({ collected_at_kst: kstNow(), items }));

  // Only the per-notice page carries the barcode and the lead agency.
  const details = new JsonLines('food-detail');
  const have = await details.load();
  const todo = items
    .filter((item) => item.hmpgpblict_prcsdtm.replaceAll('.', '-') >= FROM && !have.has(item.rtrvldsuse_seq))
    .map((item) => item.rtrvldsuse_seq);
  await pool(todo, async (id) => {
    const html = await request(`https://www.foodsafetykorea.go.kr/popup/suspensionDetail.do?search_keyword=${id}`);
    await details.add({ id, collected_at_kst: kstNow(), fields: parseFoodDetail(html) });
  });
  console.log(`[food] detail complete (${have.size + todo.length})`);
}

const SOURCES = { consumer24: collectConsumer24, kats: collectKats, food: collectFood };

async function main() {
  const args = process.argv.slice(2);
  await mkdir(CACHE, { recursive: true });
  if (!args.includes('--build-only')) {
    const only = args.find((arg) => arg.startsWith('--source='))?.split('=')[1];
    const chosen = only ? [SOURCES[only]] : Object.values(SOURCES);
    if (chosen.includes(undefined)) throw new Error(`unknown source: ${only}`);
    await Promise.all(chosen.map((collect) => collect()));
    if (only) return;
  }
  const { buildSnapshot } = await import('./build_snapshot.mjs');
  await buildSnapshot({ root: ROOT, cache: CACHE, from: FROM });
}

// Not awaited: build_snapshot.mjs imports this file back, and a top-level await would make the two wait on each other.
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
