// Turns the raw portal cache into data/recalls-snapshot.json and data/recalls-kv-bulk.json.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CONSUMER24_CLASSES } from './collect_recalls.mjs';
import { fromConsumer24, fromFood, fromKats } from '../src/recalls/normalize.ts';

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const readLines = async (file) =>
  new Map(
    (await readFile(file, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .map((row) => [row.id, row]),
  );

export async function buildSnapshot({ root, cache, from }) {
  const at = (name) => path.join(cache, name);
  const [katsList, katsDetail, c24List, c24Detail, foodList, foodDetail] = await Promise.all([
    readJson(at('kats-list.json')),
    readLines(at('kats-detail.jsonl')),
    readJson(at('consumer24-list.json')),
    readLines(at('consumer24-detail.jsonl')),
    readJson(at('food-list.json')),
    readLines(at('food-detail.jsonl')),
  ]);

  const kats = katsList.items.map((item) => fromKats(item, katsDetail.get(item.id)));
  const relayed = c24List.items.filter((item) => item.origin === '국가기술표준원');
  const consumer24 = c24List.items
    .filter((item) => item.origin !== '국가기술표준원')
    .map((item) => {
      const notice = c24Detail.get(item.id);
      if (!notice) throw new Error(`no detail collected for ${item.id}; run the collector again`);
      return fromConsumer24(item, notice, CONSUMER24_CLASSES[item.code].menu);
    });
  const foodRows = foodList.items.filter((item) => foodDetail.has(item.rtrvldsuse_seq));
  const food = foodRows.map((item) => fromFood(item, foodDetail.get(item.rtrvldsuse_seq)));

  const records = [...kats, ...consumer24, ...food]
    .filter((record) => record.published_date >= from)
    .sort((a, b) => b.published_date.localeCompare(a.published_date) || a.id.localeCompare(b.id));
  const ids = new Set(records.map((record) => record.id));
  if (ids.size !== records.length) throw new Error('duplicate record ids');

  const collected_at_kst = [katsList, c24List, foodList].map((list) => list.collected_at_kst).sort().at(-1);
  const snapshot = {
    schema_version: 1,
    collected_at_kst,
    from,
    to: collected_at_kst.slice(0, 10),
    sources: [
      {
        portal: '소비자24',
        host: 'www.consumer.go.kr',
        status: 'collected',
        listed: c24List.items.length,
        kept: consumer24.length,
        note: `국가기술표준원 공표 ${relayed.length}건은 원 기관 포털에서 직접 읽어 중복을 뺐습니다. 식품 공표는 이 포털에 2024년 이후 등록분이 없습니다.`,
      },
      {
        portal: '국가기술표준원 제품안전정보센터',
        host: 'www.safetykorea.kr',
        status: 'collected',
        listed: katsList.items.length,
        kept: kats.length,
        note: '국내 리콜 공표 목록과 공표문',
      },
      {
        portal: '식품안전나라',
        host: 'www.foodsafetykorea.go.kr',
        status: 'collected',
        listed: foodList.items.length,
        kept: food.length,
        note: '포털이 현재 공개하는 회수·판매중지 목록 중 2024년 이후 등록분. 포털에서 내려간 과거 공표는 들어 있지 않습니다.',
      },
      {
        portal: '의약품안전나라',
        host: 'nedrug.mfds.go.kr',
        status: 'not_collected',
        listed: 0,
        kept: 0,
        note: 'robots.txt가 모든 수집기를 거절해 읽지 않았습니다. 의약품·의약외품·화장품 회수는 소비자24에 등록된 공표로 대신합니다. 행정처분 목록은 data.go.kr 무료 키가 필요합니다.',
      },
    ],
    records,
  };

  // One notice per line keeps weekly diffs readable.
  const { records: _, ...head } = snapshot;
  const body = `${JSON.stringify(head).slice(0, -1)},"records":[\n${records.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`;
  await writeFile(path.join(root, 'data', 'recalls-snapshot.json'), body);

  // Two keys, so a weekly refresh is two KV writes. The small one tells the Worker whether to read the big one.
  const bulk = [
    { key: 'recalls:v1:meta', value: JSON.stringify({ ...head, count: records.length }) },
    { key: 'recalls:v1:snapshot', value: JSON.stringify(snapshot) },
  ];
  await writeFile(path.join(root, 'data', 'recalls-kv-bulk.json'), `${JSON.stringify(bulk)}\n`);

  const tally = (field) =>
    records.reduce((sum, record) => ({ ...sum, [record[field]]: (sum[record[field]] ?? 0) + 1 }), {});
  console.log(`[build] ${records.length} notices, ${from} to ${snapshot.to}`);
  for (const field of ['source_agency', 'category', 'recall_type']) console.log(`[build] ${field}`, tally(field));
  return snapshot;
}
