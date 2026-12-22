import { brandKeys, brandsMentioned, leadingBrand, marqueOf, squash } from './brands.ts';
import type { RecallCategory, RecallRecord, RecallType } from './types.ts';

export interface PortalNotice {
  id: string;
  collected_at_kst: string;
  fields: Record<string, string>;
}
export interface KatsListItem {
  id: string;
  title: string;
  model: string;
  company: string;
  kind: string;
  barcode: string;
  date: string;
}
export interface Consumer24ListItem {
  id: string;
  title: string;
  company: string;
  period: string;
  origin: string;
  barcode: string;
  code: string;
}
export type FoodListItem = Record<string, string>;

const BLANK = /^(?:-|없음|해당\s*없음|해당사항\s*없음|n\/?a|미상|확인\s*불가|데이터없음|선택)?$/i;
const clean = (value = '') => {
  const flat = value
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return BLANK.test(flat) ? '' : flat;
};
export const isoDate = (value = '') => {
  const found = value.match(/(20\d\d)[.\-/ ]?(\d\d)[.\-/ ]?(\d\d)/);
  return found ? `${found[1]}-${found[2]}-${found[3]}` : '';
};

/** Filings made through counsel name the lawyer; the notice is about the brand. */
const party = (value = '') => clean(value.replace(/\([^)]*(?:대리|변호사|@)[^)]*\)/g, ''));
const brandName = (value = '') => (/\p{L}/u.test(value) ? clean(value) : '');

/** Maps the portal's wording to one of three types. 기타 on a ministry notice means a sales or import ban. */
export function recallType(label: string): RecallType {
  const word = label.replace(/\s+/g, '');
  if (/자발|자진/.test(word)) return 'voluntary';
  if (/명령|강제|회수·판매중지/.test(word)) return 'mandatory';
  return 'administrative';
}

const BABY = /어린이|유아|아동|아기|신생아|베이비|완구|학용품|유모차|카시트|아섬|유섬|노리개|보행기|키즈/;
const MOBILITY = /전동킥보드|전동보드|전기자전거|이륜자전거|자전거|이륜차|승차용|휠셋|스티어링|킥보드|bicycle|brompton/i;
const APPLIANCE =
  /전기(?!설비용품)|전자|전지|배터리|충전|직류전원|전원공급|변압기|와플기기|담배가열|standing fan|motor starter|그리스 건|콘센트|플러그|멀티탭|케이블|조명|등기구|LED|램프|조광기|가습기|제습기|에어컨|선풍기|청소기|밥솥|다리미|마사지|블렌딩|블루투스|이어폰|스피커|프로젝터|projector|glasses|레인지|식기세척기|음식물처리기|공기청정기|미용기기|모발|눈썹 열|난로|adaptor|soundcore|stand pro/i;

export function categorize(product: string, code = ''): RecallCategory {
  if (code === '0301') return 'mobility';
  if (code === '0206') return 'cosmetics';
  if (code === '0204' || code === '0207') return 'other';
  if (code === '0205' || code === '0208' || code === '0405') return 'household';
  if (code === '0401') return /공기청정기/.test(product) ? 'appliances' : 'household';
  if (BABY.test(product)) return 'baby';
  if (MOBILITY.test(product)) return 'mobility';
  if (APPLIANCE.test(product)) return 'appliances';
  return 'household';
}

const LABELS = /\(?\s*(?:기본\s*모델|파생\s*모델|모델\s*명?|품명|품번|제품명|온라인|제조번호|추가모델)\s*\)?\s*[:：]?/g;

const UNIT = /^[\d.,]+(?:mah|ah|wh|kv|v|w|ml|l|kg|g|cm|mm|m|hz|inch|p|k)$/i;

/** Splits a free-text model cell into the strings a shopper can compare with a label. */
export function extractModels(raw: string): string[] {
  const text = clean(raw).replace(/\n/g, ',');
  if (!text) return [];
  const body = text.replace(/\((?=[^)]*(?:동일|차이|파생|제외|기준))[^)]*\)/g, ' ').replace(LABELS, ',');
  const chunks = body.split(/[,;、]|\s\/\s/).map((chunk) => chunk.trim());
  const found = new Set<string>();
  for (const chunk of chunks) {
    const codes = chunk.match(/[A-Za-z0-9][A-Za-z0-9\-_.+/]*[A-Za-z0-9]/g) ?? [];
    const modelLike = codes.filter((code) => /\d/.test(code) && /[A-Za-z]/.test(code) && code.length >= 4 && !UNIT.test(code));
    if (chunk.length > 1 && chunk.length <= 40) found.add(chunk);
    else modelLike.forEach((code) => found.add(code));
    if (modelLike.length > 1 || /[가-힣(]/.test(chunk)) modelLike.forEach((code) => found.add(code));
  }
  return [...found].filter((model) => !BLANK.test(model)).slice(0, 120);
}

const ALL_LOTS = /전\s*제조번호|모든\s*제조번호|전\s*제품|전\s*로트|전체\s*제조번호/;

/** One factual line: portal bullets and measurement tables dropped, wording untouched. */
export function summarize(...parts: (string | undefined)[]): string {
  const lines = parts
    .map((part) => (part ?? '').split('\n').map((line) => line.trim()).find((line) => line && !BLANK.test(line)) ?? '')
    .map((line) => clean(line.replace(/^[ㅇ○●·•◦\-*\s]+/u, '').replace(/^\d+[.)]\s*/, '')))
    .filter(Boolean);
  const joined = [...new Set(lines)].join(' / ');
  return joined.length > 180 ? `${joined.slice(0, 177).trimEnd()}...` : joined;
}

/** A shop's service number is useful; a small seller's mobile number is not ours to republish. */
function publicContact(value: string): string {
  const kept = clean(
    value
      .replace(/01[016789][-.\s)]*\d{3,4}[-.\s]*\d{4}/g, '')
      .replace(/[\w.+-]+@[\w.-]+|\S*\*\S*|\[(?:연락처\s*)?조회\]|연락처\s*:?/g, '')
      .replace(/[\s:/(]+$/, ''),
  );
  // A name without any number left is not a way to reach anyone.
  return /\d{3}/.test(kept) ? kept : '';
}

/** Cells often repeat the product name or a bare word where a number belongs; matching those would be a false hit. */
const identifies = (model: string, product: string, namesCount: boolean) =>
  squash(model) !== squash(product) && (/\d/.test(model) || (namesCount && (squash(model).length >= 5 || /^[A-Za-z -]{3,}$/.test(model)) && !/혼합|색상/.test(model)));

function finish(
  record: Omit<RecallRecord, 'brand_keys' | 'mention_keys'>,
): RecallRecord {
  const { brand_raw, company_raw, category, product_name } = record;
  const importer = category === 'mobility' && record.id.startsWith('c24-') && brand_raw;
  const marque = importer ? marqueOf(brand_raw, product_name) : undefined;
  // On food, cosmetics and vehicles the name on the front is the brand's own product, whoever made or imported it.
  const front = category === 'food' || category === 'cosmetics' || importer ? leadingBrand(product_name, category) : undefined;
  const own = marque ? [marque] : [...brandKeys(brand_raw, category), ...(importer ? [] : brandKeys(company_raw, category))];
  const brand_keys = [...new Set([...own, ...(front && !marque ? [front] : [])])];
  const mention_keys = brandsMentioned(record.product_name, record.category).filter((key) => !brand_keys.includes(key));
  return { ...record, brand_keys, mention_keys };
}

export function fromKats(item: KatsListItem, notice: PortalNotice): RecallRecord {
  const f = notice.fields;
  const fullName = clean((f['품목명'] || item.title).replace(/\(假\)\s*/g, ''));
  const official = fullName.match(/^(.+?)(?:\((?:아섬|유섬)\))?\((.{2,})\)$/);
  const kind = clean(f['조치구분'] || item.kind);
  return finish({
    id: `kats-${item.id}`,
    source_agency: '국가기술표준원',
    origin_agency: '국가기술표준원',
    category: categorize(`${fullName} ${/^CB/.test(clean(f['인증/신고번호'])) ? '어린이' : ''}`),
    brand_raw: brandName(f['브랜드명']),
    company_raw: party(f['사업자명'] || item.company),
    product_name: official && /[가-힣]/.test(official[2] ?? '') ? clean(official[1]) : fullName,
    model_numbers: extractModels(f['모델명'] || item.model).filter((model) => identifies(model, fullName, true)),
    barcodes: (item.barcode.match(/\d{8,14}/g) ?? []).slice(0, 20),
    all_lots: false,
    made_period: '',
    recall_type: recallType(kind),
    recall_type_raw: kind,
    published_date: isoDate(item.date),
    hazard_summary: summarize(f['제품결함'], f['위해정보']),
    contact: publicContact([f['문의처'], f['연락처']].filter(Boolean).join(' ')),
    official_url: `https://www.safetykorea.kr/recall/ajax/recallBoard?recallUid=${item.id}`,
    collected_at_kst: notice.collected_at_kst,
  });
}

export function fromConsumer24(item: Consumer24ListItem, notice: PortalNotice, menu: number): RecallRecord {
  const f = notice.fields;
  const bracket = item.code === '0301' ? item.title.match(/^\[([^\]]+)\]\s*(.*)$/) : null;
  const product = clean(bracket ? bracket[2] : item.title);
  const kind = clean(f['리콜구분']);
  const lots = clean(f['제조번호']);
  const models = [...extractModels(f['모델명'] ?? ''), ...extractModels(lots)];
  return finish({
    id: `c24-${item.id.replace(/^RCLL_0*/, '')}`,
    source_agency: '소비자24',
    origin_agency: clean(f['출처'] || item.origin),
    category: categorize(product, item.code),
    brand_raw: clean(bracket?.[1]),
    company_raw: party(f['사업자명'] || f['제조사'] || item.company).replace(/^\[[^\]]*\]\s*/, ''),
    product_name: product.replace(/\s*관련\s*리콜$/, ''),
    model_numbers: [...new Set(models)].filter((model) => !ALL_LOTS.test(model) && identifies(model, product, item.code === '0301')),
    barcodes: ((f['유통표준코드'] ?? item.barcode).match(/\b\d{8,14}\b/g) ?? []).slice(0, 20),
    all_lots: ALL_LOTS.test(lots),
    made_period: clean(f['제조연월일']),
    recall_type: recallType(kind),
    recall_type_raw: kind,
    published_date: isoDate(f['리콜공표기간'] || item.period),
    hazard_summary: summarize(f['결함의내용'] ?? f['위해원인및결과'], f['위해정보']),
    contact: publicContact(f['문의처,업체주소'] ?? ''),
    official_url: `https://www.consumer.go.kr/user/ftc/consumer/recallInfo/${menu}/selectRecallInfoInternalDetail.do?recallSn=${item.id}`,
    collected_at_kst: notice.collected_at_kst,
  });
}

export const FOOD_LIST_URL =
  'https://www.foodsafetykorea.go.kr/portal/fooddanger/suspension.do?menu_grp=MENU_NEW02&menu_no=2713';

export function fromFood(item: FoodListItem, notice: PortalNotice): RecallRecord {
  const f = notice.fields;
  const expiry = clean(f['유통/소비기한'] || item['distbtmlmt']);
  const made = clean(f['제조일자'] || item['mnfdt']);
  const dates = `${expiry} ${made}`.match(/20\d\d[.\-/]\d\d[.\-/]\d\d/g) ?? [];
  // A few older notices are listed by the portal but their own page answers with an error.
  const hasPage = Object.keys(f).length > 0;
  return finish({
    id: `food-${item['rtrvldsuse_seq']}`,
    source_agency: '식약처',
    origin_agency: '식품의약품안전처',
    category: 'food',
    brand_raw: '',
    company_raw: clean(item['bsshnm']),
    product_name: clean(item['prdtnm']),
    model_numbers: [...new Set(dates.map((date) => date.replace(/[./]/g, '-')))],
    barcodes: (f['바코드번호']?.match(/\d{8,14}/g) ?? []).slice(0, 20),
    all_lots: false,
    made_period: [made && `제조일자 ${made}`, expiry].filter(Boolean).join(' · '),
    recall_type: 'mandatory',
    recall_type_raw: ['회수·판매중지', clean(f['회수등급'])].filter(Boolean).join(' '),
    published_date: isoDate(item['hmpgpblict_prcsdtm']),
    hazard_summary: summarize(f['회수사유'] || item['rtrvlprvns']),
    contact: '',
    official_url: hasPage
      ? `https://www.foodsafetykorea.go.kr/popup/suspensionDetail.do?search_keyword=${item['rtrvldsuse_seq']}`
      : FOOD_LIST_URL,
    collected_at_kst: notice.collected_at_kst,
  });
}
