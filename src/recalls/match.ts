import { brandLabel, entityKeys, squash } from './brands.ts';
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
    for (const key of record.brand_keys) {
      const own = [record.brand_raw, record.company_raw].find((name) => squash(name).includes(key));
      entry(key, displayName(own ?? (record.brand_raw || record.company_raw))).notices.push(record);
    }
    for (const key of record.mention_keys) entry(key, key).mentions.push(record);
  }
  return { snapshot, byId, brands };
}

export const displayName = (raw: string) =>
  raw.replace(/\(\s*[주유]\s*\)|㈜|주식회사|유한회사/g, '').replace(/\s+/g, ' ').trim() || raw;

export interface BrandMatch {
  label: string;
  /** Page of the brand on this site, present only when the snapshot knows the brand. */
  slug: string | null;
  /** Notices the brand answers for, limited to one kind of product when a category was given. */
  notices: RecallRecord[];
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
  const entries = [...keys].flatMap((key) => index.brands.get(key) ?? []);
  const unique = (records: RecallRecord[]) => [...new Map(records.map((record) => [record.id, record])).values()];
  const own = unique(entries.flatMap((found) => found.notices));
  const inScope = (record: RecallRecord) => !category || sameKind(record.category, category);
  return {
    label: name,
    slug: entries[0]?.slug ?? null,
    notices: own.filter(inScope),
    elsewhere: own.filter((record) => !inScope(record)),
    mentions: unique(entries.flatMap((found) => found.mentions)),
  };
}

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

/** 회수 also means recovering heat, money or a used bottle, so those uses are left out. */
const RECALL_WORDS =
  /리콜|판매\s*중지|행정\s*처분|제품\s*결함|결함|(?<!열\s?|에너지\s?|투자금\s?|비용\s?|자금\s?|공병\s?|용기\s?)회수(?!율|기간\s*(?:이|은)\s*빠|형|기\b)/gu;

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
  if (/vehicles|자동차|승용차|차량|전기차|자전거|킥보드/.test(text)) return 'mobility';
  if (/beauty|화장품|뷰티|선케어|클렌징|스킨|메이크업|헤어/.test(text)) return 'cosmetics';
  if (/otc|의약품|상비약/.test(text)) return 'other';
  if (/electronics|appliances|massage|가전|전자|마사지|공기청정|가습기|청소기/.test(text)) return 'appliances';
  if (/food|vitamins|nutrition|식품|음료|영양/.test(text)) return 'food';
  if (/home|office|sports|생활|가구|주방|욕실|침구/.test(text)) return 'household';
  return null;
}
