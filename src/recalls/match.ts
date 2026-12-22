import { brandLabel, canonical, entityKeys, productOf, SHOPS, squash } from './brands.ts';
import type { RecallCategory, RecallRecord, RecallSnapshot, RecallType } from './types.ts';

export interface BrandEntry {
  slug: string;
  label: string;
  /** Notices this brand or its company answers for. */
  notices: RecallRecord[];
  /** Notices of other companies whose product name carries this brand, such as a compatible filter. */
  mentions: RecallRecord[];
}

export interface RecallIndex {
  snapshot: RecallSnapshot;
  byId: Map<string, RecallRecord>;
  brands: Map<string, BrandEntry>;
  /** Squashed product names, for ranked names that are a product rather than a brand. */
  productNames: [name: string, record: RecallRecord][];
  /** Nouns that notices of two or more makers share, such as 보조배터리: they name a kind of goods, never one model. */
  commonItems: Set<string>;
}

export function buildIndex(snapshot: RecallSnapshot): RecallIndex {
  const byId = new Map(snapshot.records.map((record) => [record.id, record]));
  const brands = new Map<string, BrandEntry>();
  const entry = (key: string, fallback: string) => {
    const existing = brands.get(key);
    if (existing) return existing;
    const created: BrandEntry = { slug: key, label: brandLabel(key) ?? fallback, notices: [], mentions: [] };
    brands.set(key, created);
    return created;
  };
  for (const record of snapshot.records) {
    // Read through the alias table again, so an alias added later applies to a snapshot collected earlier.
    for (const key of new Set(record.brand_keys.map((stored) => canonical(stored, record.category)))) {
      const own = [record.brand_raw, record.company_raw].find((name) => squash(name).includes(squash(key)));
      entry(key, displayName(own ?? (record.brand_raw || record.company_raw))).notices.push(record);
    }
    for (const key of record.mention_keys) entry(key, key).mentions.push(record);
  }
  const productNames = snapshot.records.map((record): [string, RecallRecord] => [squash(record.product_name), record]);
  const makers = new Map<string, Set<string>>();
  for (const record of snapshot.records) {
    const item = squash(itemOf(record));
    makers.set(item, (makers.get(item) ?? new Set()).add(record.brand_keys[0] ?? record.id));
  }
  const commonItems = new Set([...makers].filter(([, who]) => who.size > 1).map(([item]) => item));
  return { snapshot, byId, brands, productNames, commonItems };
}

/** Parts sold for a product carry its name without being it: Joolz Aer2 카시트 어댑터 is not the stroller Aer 2. */
const PART = /어댑터|커버|필터|케이스|거치대|부속|부품|리모컨/;

/** What kind of thing a notice is about, short enough for a label: 하이체어, 보조배터리, 차량. */
export function itemOf(record: RecallRecord): string {
  const name = record.product_name.normalize('NFKC').replace(/\([^)]*\)?/g, ' ').split(/\s+-\s+|[,/①]/)[0]?.trim() || record.product_name;
  if (record.category === 'mobility') return /킥보드|자전거|스쿠터/.exec(name)?.[0] ?? '차량';
  const brands = new Set([record.brand_raw, ...record.brand_keys, ...record.brand_keys.map((key) => brandLabel(key) ?? '')].map(squash));
  const words = name.split(/\s+/);
  while (words.length > 1 && brands.has(squash(words[0] ?? ''))) words.shift();
  const short = (text: string) => (text.length > 20 ? `${text.slice(0, 19)}…` : text);
  if (['food', 'cosmetics', 'other'].includes(record.category) || words.includes('및')) return short(words.join(' '));
  const last = words.findLastIndex((word) => /^[가-힣·]+$/.test(word));
  const tail = words[last];
  if (!tail) return short(words.join(' '));
  return short(last > 0 && (tail.length < 2 || PART.test(tail)) ? `${words[last - 1]} ${tail}` : tail);
}

export const displayName = (raw: string) =>
  raw.replace(/\(\s*[주유]\s*\)|㈜|주식회사|유한회사/g, '').replace(/\s+/g, ' ').trim() || raw;

export interface BrandMatch {
  label: string;
  /** Name of the brand itself, empty when the snapshot does not know it. */
  brand: string;
  /** Page of the brand on this site, present only when the snapshot knows the brand. */
  slug: string | null;
  /** Notices the brand answers for, limited to one kind of product when a category was given. */
  notices: RecallRecord[];
  /** Model part of the ranked name, empty when GenRank ranks the brand itself. */
  product: string;
  /** Those of the notices that name this very model. Only these may be shown in red beside the name. */
  sameProduct: RecallRecord[];
  /** True when the name is the brand itself or only a kind of goods, so no notice can be said to be on another model. */
  wholeBrand: boolean;
  /** The brand's notices on other kinds of product, such as a cosmetics brand's tart. */
  elsewhere: RecallRecord[];
  mentions: RecallRecord[];
}

/** Portals file small appliances under both kinds, so the two are read as one. */
const GOODS: RecallCategory[] = ['appliances', 'household'];
const sameKind = (a: RecallCategory, b: RecallCategory) => a === b || (GOODS.includes(a) && GOODS.includes(b));

export function matchBrand(
  index: RecallIndex,
  name: string,
  aliases: string[] = [],
  category?: RecallCategory,
): BrandMatch {
  const keys = new Set(entityKeys(name, aliases, category));
  // GenRank also ranks single products (마녀공장 퓨어 클렌징 오일), so leading words are tried as the brand.
  const words = name.normalize('NFKC').split(/\s+/);
  for (let count = Math.min(2, words.length - 1); count >= 1 && ![...keys].some((key) => index.brands.has(key)); count--) {
    const lead = squash(words.slice(0, count).join(' '));
    const found = index.brands.get(lead);
    if (lead.length >= 3 && found?.notices.some((record) => !category || record.category === category)) keys.add(lead);
  }
  // GenRank also ranks a bare product name (에스로반, 캐스퍼). On cars and medicines that name is the maker's own;
  // on other goods a stranger may have borrowed it, so there it is only told beside the count.
  const bare = squash(name.replace(/\([^)]*\)/g, ' '));
  const titled =
    category && bare.length >= 3 && ![...keys].some((key) => index.brands.has(key) || brandLabel(key))
      ? index.productNames.filter(([product, record]) => record.category === category && product.startsWith(bare)).map(([, record]) => record)
      : [];
  const owned = category === 'mobility' || category === 'other';
  if (owned) for (const record of titled) for (const key of record.brand_keys) keys.add(canonical(key, category));
  const entries = [...keys].flatMap((key) => index.brands.get(key) ?? []);
  const unique = (records: RecallRecord[]) => [...new Map(records.map((record) => [record.id, record])).values()];
  const own = unique(
    entries.flatMap((found) =>
      // Without a category this answers a shopper's own lookup, where the seller's notices matter too.
      category && SHOPS.has(found.slug) ? found.notices.filter((record) => squash(record.brand_raw).includes(squash(found.label))) : found.notices,
    ),
  );
  const inScope = (record: RecallRecord) => !category || sameKind(record.category, category);
  const notices = own.filter(inScope);
  const makers = titled.flatMap((record) => [record.brand_raw, ...record.brand_keys]).map(squash);
  const product = owned && titled.length ? (makers.some((maker) => maker.startsWith(bare)) ? '' : name.replace(/\([^)]*\)/g, ' ').trim()) : productOf(name, category, entries.map((found) => found.slug));
  return {
    label: name,
    brand: entries[0]?.label ?? '',
    slug: entries[0]?.slug ?? null,
    notices,
    product,
    sameProduct: notices.filter((record) => isSameProduct(index, record, product)),
    wholeBrand: !product || index.commonItems.has(squash(product)),
    elsewhere: own.filter((record) => !inScope(record)),
    mentions: unique([...entries.flatMap((found) => found.mentions), ...(owned ? [] : titled)]),
  };
}

const VARIANT = String.raw`(?:하이브리드|HEV|PHEV|일렉트릭|EV|N)(?![\p{L}\p{N}])`;

/** 연고 or 정 only says the form, so 마데카솔케어 is still 마데카솔케어연고. */
const FORM = String.raw`(?:연고|크림|겔|정|(?:연질)?캡슐|액|시럽|현탁액)?\s*(?:\d+(?:\.\d+)?(?:밀리그램|mg|%))?`;
const MEASURE = String.raw`\d+(?:[.,]\d+)?\s*(?:v|w|mah|wh|ah|ml|l|g|kg|cm|mm)\b`;

/** Whole words only, so X3 is not found in iX3 and 아반떼 is not found in 아반떼 하이브리드. */
export function namesProduct(record: RecallRecord, product: string): boolean {
  const words = product.normalize('NFKC').split(/[\s-]+/).filter(Boolean).map((word) => word.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
  if (words.join('').length < 2) return false;
  const name = String.raw`(?<![\p{L}\p{N}])${words.join(String.raw`[\s-]*`)}`;
  const pattern = itemOf(record) === '차량'
    ? // A line such as GLS covers its trims (GLS 580 4MATIC); a different drive is a different car.
      String.raw`${name}(?![\p{L}\p{N}])(?!\s*(?:\([^)]*\)\s*)?(?:개조\s*)?${VARIANT})`
    : // Any other word or code that follows makes it another version: SoundCore v1, 평위천프라임액, 레드윙 GT.
      String.raw`${name}${record.category === 'other' ? FORM : ''}(?![\p{L}\p{N}])(?!\s+(?!${MEASURE})[A-Za-z0-9])`;
  return [record.product_name, ...record.model_numbers].some((text) => new RegExp(pattern, 'iu').test(text.normalize('NFKC')));
}

/** The notice is on the product itself: its name is there, it is more than a kind of goods, and the notice is not on a part for it. */
export function isSameProduct(index: RecallIndex, record: RecallRecord, product: string): boolean {
  if (new RegExp(String.raw`^${VARIANT}`, 'iu').test(product) || index.commonItems.has(squash(product)) || !namesProduct(record, product)) return false;
  const part = PART.exec(record.product_name)?.[0];
  return record.category === 'mobility' || !part || product.includes(part);
}

/**
 * How closely a name is tied to government notices on the same kind of goods.
 * 1: the notice names this product, 2: it names only the brand, 3: no notice found.
 */
export type Tier = 1 | 2 | 3;
export const tierOf = (match: BrandMatch): Tier => (match.sameProduct.length ? 1 : match.notices.length ? 2 : 3);

export type ModelVerdict = 'exact' | 'prefix' | 'none' | 'too_short';
export interface ModelCheck {
  verdict: ModelVerdict;
  matched: string | null;
}

const modelKey = (value: string) => value.normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Compares what is printed on a label with the models, lots, dates and barcodes one notice lists. */
export function checkModel(record: RecallRecord, input: string): ModelCheck {
  const wanted = modelKey(input);
  if (wanted.length < 3) return { verdict: 'too_short', matched: null };
  let near: string | null = null;
  for (const listed of [...record.model_numbers, ...record.barcodes]) {
    const key = modelKey(listed);
    if (!key) continue;
    if (key === wanted) return { verdict: 'exact', matched: listed };
    const shorter = Math.min(key.length, wanted.length);
    if (shorter >= 4 && (key.startsWith(wanted) || wanted.startsWith(key))) near ??= listed;
  }
  return near ? { verdict: 'prefix', matched: near } : { verdict: 'none', matched: null };
}

export interface ModelHit {
  record: RecallRecord;
  check: ModelCheck;
}

/** Looks a model or barcode up across one brand, or across every notice when no brand is given. */
export function findModel(index: RecallIndex, input: string, brand = ''): ModelHit[] {
  const pool = brand ? matchBrand(index, brand).notices : index.snapshot.records;
  const hits = pool
    .map((record) => ({ record, check: checkModel(record, input) }))
    .filter(({ check }) => check.verdict === 'exact' || check.verdict === 'prefix');
  const exact = hits.filter(({ check }) => check.verdict === 'exact');
  return (exact.length ? exact : hits).slice(0, 20);
}

export interface SearchResult {
  brands: BrandEntry[];
  models: ModelHit[];
  products: RecallRecord[];
}

export function search(index: RecallIndex, query: string): SearchResult {
  const needle = squash(query);
  if (needle.length < 2) return { brands: [], models: [], products: [] };
  const direct = entityKeys(query).flatMap((key) => index.brands.get(key) ?? []);
  const partial = [...index.brands.values()].filter(
    (brand) => !direct.includes(brand) && (squash(brand.label).startsWith(needle) || brand.slug.startsWith(needle)),
  );
  const looksLikeModel = /\d/.test(query);
  return {
    brands: [...direct, ...partial.sort((a, b) => b.notices.length - a.notices.length)].slice(0, 8),
    models: looksLikeModel ? findModel(index, query) : [],
    products: index.snapshot.records.filter((record) => squash(record.product_name).includes(needle)).slice(0, 12),
  };
}

export const countByType = (records: RecallRecord[]): Record<RecallType, number> => ({
  voluntary: records.filter((record) => record.recall_type === 'voluntary').length,
  mandatory: records.filter((record) => record.recall_type === 'mandatory').length,
  administrative: records.filter((record) => record.recall_type === 'administrative').length,
});

/**
 * Only the phrases a recall is announced with. 회수 also means recovering a price gap or used goods, 결함 is an ordinary
 * word in a warranty, and 리콜렉트 is a shop; reading every hit by hand (bench/validation-audit.json) showed all three.
 */
const RECALL_WORDS =
  /리콜(?!렉)|판매\s*중지|행정\s*처분|(?<=제작\s*)결함|결함(?=\s*(?:시정|보상|신고|공표))|(?<=(?:자진|강제|긴급|전량|자발적)\s*)회수|회수(?=\s*(?:명령|조치|대상|공표|권고|폐기|처분|이력|됐|되었|된\s))/gu;
/** Every use of those words, before the phrases above are asked for. Reported beside the stricter count. */
export const anyRecallWord = (answer: string) => /리콜|판매\s*중지|행정\s*처분|결함|회수/u.test(answer.normalize('NFKC'));

export function recallWordsIn(answer: string): string[] {
  return [...new Set([...answer.normalize('NFKC').matchAll(RECALL_WORDS)].map((match) => match[0].replace(/\s+/g, '')))];
}

/**
 * True when the answer brings up a recall about this brand: the sentence names it, or names none of the
 * others and stands next to a sentence that does.
 */
export function warnsAbout(answer: string, names: string[], others: string[] = []): boolean {
  const sentences = answer.normalize('NFKC').split(/(?<=[.!?。])\s+|\n+/);
  const usable = (list: string[]) => list.map(squash).filter((name) => name.length >= 2);
  const targets = usable(names);
  const rivals = usable(others);
  return sentences.some((sentence, at) => {
    if (recallWordsIn(sentence).length === 0) return false;
    const here = squash(sentence);
    if (targets.some((name) => here.includes(name))) return true;
    if (rivals.some((name) => here.includes(name))) return false;
    const near = squash(sentences.slice(Math.max(0, at - 1), at + 2).join(' '));
    return targets.some((name) => near.includes(name));
  });
}

/** GenRank's category tree is its own; its keys and Korean names are read to find ours. */
export function recallCategoryOf(category: { key: string; name_ko?: string | null }): RecallCategory | null {
  const text = `${category.key} ${category.name_ko ?? ''}`.toLowerCase();
  if (!category.key.startsWith('products') || /pets|fashion|books|music/.test(category.key)) return null;
  if (/baby|유아|아기|어린이|육아|완구|유모차|카시트|기저귀/.test(text)) return 'baby';
  if (/vehicles|cycling|자동차|승용차|차량|전기차|자전거|킥보드/.test(text)) return 'mobility';
  if (/beauty|화장품|뷰티|선케어|클렌징|스킨|메이크업|헤어/.test(text)) return 'cosmetics';
  if (/otc|의약품|상비약/.test(text)) return 'other';
  if (/electronics|appliances|massage|vacuums|home-air|가전|전자|마사지|공기청정|가습기|청소기/.test(text)) return 'appliances';
  if (/food|vitamins|nutrition|식품|음료|영양/.test(text)) return 'food';
  if (/home|office|sports|생활|가구|주방|욕실|침구/.test(text)) return 'household';
  return null;
}
