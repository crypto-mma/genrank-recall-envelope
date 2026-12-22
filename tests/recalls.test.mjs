import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { categorize, extractModels, fromFood, fromKats, recallType, summarize } from '../src/recalls/normalize.ts';
import { buildIndex, checkModel, findModel, matchBrand, recallWordsIn, warnsAbout } from '../src/recalls/match.ts';
import { PRESETS } from '../src/views/home.ts';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const snapshot = read('recalls-snapshot.json');
const index = buildIndex(snapshot);

describe('collected snapshot', () => {
  const HOSTS = ['www.consumer.go.kr', 'www.safetykorea.kr', 'www.foodsafetykorea.go.kr'];

  it('holds real notices from every collected portal, each with an official address', () => {
    expect(snapshot.records.length).toBeGreaterThan(3000);
    expect(new Set(snapshot.records.map((record) => record.id)).size).toBe(snapshot.records.length);
    for (const record of snapshot.records) {
      expect(HOSTS).toContain(new URL(record.official_url).host);
      expect(record.published_date).toMatch(/^202[456]-\d\d-\d\d$/);
      expect(record.collected_at_kst).toMatch(/^2026-12-\d\dT.*\+09:00$/);
      expect(record.product_name).not.toBe('');
    }
    for (const source of snapshot.sources.filter(({ status }) => status === 'collected')) expect(source.kept).toBeGreaterThan(0);
  });

  it('republishes no mobile numbers or personal mail', () => {
    const text = JSON.stringify(snapshot.records);
    expect(text).not.toMatch(/\b01[016789][-. ]\d{3,4}[-. ]\d{4}\b/);
    expect(text).not.toMatch(/@(?:naver|gmail|daum|hanmail)\./);
  });

  it('matches what the KV bulk file would load', () => {
    const bulk = Object.fromEntries(read('recalls-kv-bulk.json').map(({ key, value }) => [key, JSON.parse(value)]));
    expect(bulk['recalls:v1:snapshot']).toEqual(snapshot);
    expect(bulk['recalls:v1:meta'].collected_at_kst).toBe(snapshot.collected_at_kst);
  });
});

describe('normalization', () => {
  const kats = (kind) =>
    fromKats(
      { id: '1', title: '보조배터리', model: 'A1642', company: '앤커이노베이션스', kind, barcode: '0194644098728', date: '2026-01-02' },
      { collected_at_kst: '2026-12-22T20:00:00+09:00', fields: { 품목명: '보조배터리', 브랜드명: 'Anker', 조치구분: kind, 제품결함: 'ㅇ 과열 우려\n표', 문의처: '고객센터 02-123-4567 / 010-1234-5678' } },
    );

  it('keeps voluntary and ordered recalls apart and preserves the original wording', () => {
    expect(kats('자발적 리콜')).toMatchObject({ recall_type: 'voluntary', recall_type_raw: '자발적 리콜' });
    expect(kats('수거·교환 등 명령')).toMatchObject({ recall_type: 'mandatory' });
    expect(recallType('자진회수')).toBe('voluntary');
    expect(recallType('기타')).toBe('administrative');
  });

  it('reads brand, category, reason and contact', () => {
    const record = kats('자발적 리콜');
    expect(record).toMatchObject({ category: 'appliances', model_numbers: ['A1642'], hazard_summary: '과열 우려' });
    expect(record.brand_keys).toContain('anker');
    expect(record.contact).toContain('02-123-4567');
    expect(record.contact).not.toContain('010');
  });

  it('turns food expiry dates into comparable lot keys', () => {
    const item = { rtrvldsuse_seq: '9', bsshnm: '회사', prdtnm: '가공품', rtrvlprvns: '대장균', hmpgpblict_prcsdtm: '2026-11-02' };
    const record = fromFood(item, { collected_at_kst: '', fields: { '유통/소비기한': '2026.12.25 까지' } });
    expect(record).toMatchObject({ category: 'food', recall_type: 'mandatory', model_numbers: ['2026-12-25'] });
  });

  it('splits model cells without taking units for models', () => {
    expect(extractModels('기본모델: STH-600G, 파생모델: STH-600B')).toEqual(expect.arrayContaining(['STH-600G', 'STH-600B']));
    expect(extractModels('A1642, 10000mAh')).toContain('A1642');
    expect(categorize('어린이용 전동완구')).toBe('baby');
    expect(categorize('그랜저', '0301')).toBe('mobility');
    expect(summarize('ㅇ 납 기준치 초과', 'ㅇ 납 기준치 초과')).toBe('납 기준치 초과');
  });
});

describe('brand and model matching', () => {
  it.each(PRESETS)('preset $id with $model is a real, exact hit', ({ id, model }) => {
    expect(checkModel(index.byId.get(id), model).verdict).toBe('exact');
  });

  it('finds a model however it is typed', () => {
    const anker = index.byId.get('kats-10021263');
    expect(checkModel(anker, ' a-1642 ').verdict).toBe('exact');
    expect(checkModel(anker, 'ZZ9999').verdict).toBe('none');
    expect(checkModel(anker, 'A1').verdict).toBe('too_short');
    expect(findModel(index, 'A1642', '앤커').map(({ record }) => record.id)).toContain('kats-10021263');
  });

  it('joins Korean, English and legal names of one brand', () => {
    const ids = (name) => matchBrand(index, name).notices.map((record) => record.id);
    expect(ids('앤커')).toEqual(ids('Anker'));
    expect(ids('앤커').length).toBeGreaterThan(0);
  });

  it("does not count another company's compatible part against the brand", () => {
    const thirdParty = snapshot.records.find((record) => record.mention_keys.includes('dyson'));
    const dyson = matchBrand(index, '다이슨');
    expect(dyson.mentions).toContain(index.byId.get(thirdParty.id));
    expect(dyson.notices).not.toContain(index.byId.get(thirdParty.id));
  });

  it('reports nothing for a brand with no notice', () => {
    expect(matchBrand(index, '세상에없는브랜드')).toMatchObject({ slug: null, notices: [], elsewhere: [], mentions: [] });
  });

  it('keeps a notice on another kind of product out of a category count but still tells of it', () => {
    const sunscreen = matchBrand(index, '이니스프리', [], 'cosmetics');
    expect(sunscreen.notices).toEqual([]);
    expect(sunscreen.elsewhere.map((record) => record.category)).toEqual(['food']);
    expect(matchBrand(index, '이니스프리').notices).toHaveLength(1);
  });

  it('files an importer notice under the marque on the vehicle', () => {
    const count = (name) => matchBrand(index, name, [], 'mobility').notices.length;
    for (const marque of ['링컨', '지프', '푸조', '렉서스', '제네시스', '캐딜락', '재규어']) expect(count(marque), marque).toBeGreaterThan(0);
    const lincoln = new Set(matchBrand(index, '링컨').notices);
    expect(matchBrand(index, '포드').notices.some((record) => lincoln.has(record))).toBe(false);
  });
});

describe('recall mentions inside AI answers', () => {
  it('counts recall words and skips look-alikes', () => {
    expect(recallWordsIn('일부 모델은 리콜되었고 판매 중지 상태입니다. 행정처분, 결함도 있습니다.')).toEqual(['리콜', '판매중지', '행정처분', '결함']);
    expect(recallWordsIn('식약처가 회수 명령을 냈습니다.')).toEqual(['회수']);
    expect(recallWordsIn('열회수 환기장치는 비용 회수가 빠르고 폐열 회수율이 높습니다.')).toEqual([]);
  });

  it('credits a warning only when the brand is next to it', () => {
    const answer = '앤커와 벨킨이 좋습니다. 가격은 비슷합니다. 케이블도 확인하세요. 샤오미 일부 모델은 리콜되었습니다.';
    expect(warnsAbout(answer, ['샤오미'])).toBe(true);
    expect(warnsAbout(answer, ['앤커'])).toBe(false);
    const next = '앤커, 삼성전자 순으로 보세요. 앤커 일부 모델은 리콜되었습니다.';
    expect(warnsAbout(next, ['삼성전자'], ['앤커'])).toBe(false);
    expect(warnsAbout('앤커가 무난합니다. 일부 모델은 리콜되었습니다.', ['앤커'], ['벨킨'])).toBe(true);
  });
});
