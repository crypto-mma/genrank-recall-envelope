import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { categorize, extractModels, fromFood, fromKats, recallType, summarize } from '../src/recalls/normalize.ts';
import { buildIndex, checkModel, findModel, matchBrand, namesProduct, recallWordsIn, warnsAbout } from '../src/recalls/match.ts';
import { productOf } from '../src/recalls/brands.ts';
import { answerBody, answerLines } from '../src/views/answer.ts';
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

describe('ranked products', () => {
  it('takes the brand off a ranked name', () => {
    expect(productOf('기아 EV3', 'mobility')).toBe('EV3');
    expect(productOf('Hyundai Palisade', 'mobility')).toBe('팰리세이드');
    expect(productOf('이케아')).toBe('');
    expect(matchBrand(index, '이케아', [], 'household').sameProduct).toEqual([]);
  });

  it('finds only notices that name that very model', () => {
    const named = (product, product_name, model_numbers = [], category = 'mobility') =>
      namesProduct({ product_name, model_numbers, category, brand_raw: '', brand_keys: [] }, product);
    expect(named('X3', 'BMW X3 xDrive20i')).toBe(true);
    expect(named('X3', 'BMW iX3 50 xDrive')).toBe(false);
    expect(named('K5', 'K5 등 2차종', ['K5(DL3)'])).toBe(true);
    expect(named('아반떼', '아반떼 하이브리드 (CN7 HEV)')).toBe(false);
    expect(named('캐스퍼', '캐스퍼 일렉트릭')).toBe(false);
    expect(named('10,000mAh 22.5W', '보조배터리', [], 'appliances')).toBe(false);
    expect(named('Soundcore', '블루투스 스피커', ['SoundCore v1'], 'appliances')).toBe(false);
    expect(named('레드윙', '전동킥보드', ['레드윙 GT 48V'], 'mobility')).toBe(false);
    expect(named('레드윙 GT', '전동킥보드', ['레드윙 GT 48V'], 'mobility')).toBe(true);
    expect(named('마데카솔케어', '마데카솔케어연고', [], 'other')).toBe(true);
    expect(named('마데카솔', '마데카솔케어연고', [], 'other')).toBe(false);
  });

  it('separates a model from its brand in the counts', () => {
    const seltos = matchBrand(index, '기아 셀토스', [], 'mobility');
    expect(seltos.sameProduct.length).toBeGreaterThan(0);
    expect(seltos.notices.length).toBeGreaterThan(seltos.sameProduct.length);
  });

  it('does not hold a shop answerable for goods it only sold, unless a shopper asks for the shop', () => {
    expect(matchBrand(index, '쿠팡', [], 'household').notices).toEqual([]);
    expect(matchBrand(index, '쿠팡').notices.length).toBeGreaterThan(0);
    expect(matchBrand(index, '노브랜드', [], 'food').notices).toEqual([]);
  });
});

describe('recall mentions inside AI answers', () => {
  it('keeps the words of an answer and drops its markup', () => {
    const answer = '### 추천\n\n- **앤커**: [공식몰](https://example.com/a) 참고\n| 제품 | 값 |\n|---|---|\n| A | 1만 |\n<script>x</script>';
    expect(answerLines(answer)).toEqual(['**추천**', '· **앤커**: 공식몰 참고', '제품 · 값', 'A · 1만', '<script>x</script>']);
    expect(String(answerBody(answer))).toContain('&#60;script&#62;');
    expect(String(answerBody(answer))).not.toContain('<script>');
  });

  it('never hides a recall mention below the fold', () => {
    const long = [...Array(9).fill('무난한 제품이에요.'), '이 모델은 리콜됐어요.'].join('\n');
    expect(String(answerBody(long))).toMatch(/<details open>[\s\S]*<mark>리콜<\/mark>/);
    expect(String(answerBody(long.replace('리콜', '교체')))).toContain('<details><summary>');
  });

  it('counts recall words and skips look-alikes', () => {
    expect(recallWordsIn('일부 모델은 리콜되었고 판매 중지 상태입니다. 행정처분, 제작 결함도 있습니다.')).toEqual(['리콜', '판매중지', '행정처분', '결함']);
    expect(recallWordsIn('식약처가 회수 명령을 냈습니다.')).toEqual(['회수']);
    expect(recallWordsIn('자진 회수 중인 제품이고, 회수 대상 제조번호가 있습니다.')).toEqual(['회수']);
    expect(recallWordsIn('연료비 절감으로 차액을 빠르게 회수할 수 있습니다. 수명이 다하면 회수까지 해 줍니다.')).toEqual([]);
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
