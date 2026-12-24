// Reads an AI answer someone pasted in, finds the brands and products it names, and ties each to government notices.
// The text is used for this one reply: nothing here stores or logs it.

import { modelCodes } from '../public/codes.js';
import type { GenRankClient } from './genrank/client.ts';
import type { CategoriesResponse } from './genrank/types.ts';
import { BRAND_NAMES, brandLabel, entitySlug, squash } from './recalls/brands.ts';
import { checkModel, matchBrand, recallCategoryOf, tierOf, type BrandMatch, type RecallIndex } from './recalls/match.ts';
import type { RecallCategory, RecallRecord } from './recalls/types.ts';

export const MOST_TEXT = 12_000;
/** GenRank requests one pasted answer may cause. Rankings already read this week cost none. */
export const MOST_UPSTREAM = 5;

export interface Place {
  rank: number;
  /** Last week's rank; null when it was unranked, absent when the source does not say. */
  previous?: number | null | undefined;
  category: string;
  key: string;
  /** The ranked name, which can be another product of the same brand. */
  name: string;
  slug: string | null;
  week: string | null;
}

export interface Mention {
  name: string;
  match: BrandMatch;
  /** Address of the name in GenRank, when it has one. */
  slug: string | null;
  place: Place | null;
}

export interface Span {
  line: number;
  start: number;
  end: number;
  mention: number;
}

export interface CheckedAnswer {
  kind: RecallCategory | null;
  lines: string[];
  spans: Span[];
  mentions: Mention[];
  /** False when GenRank could not be asked about every name, so a missing rank is not read as unranked. */
  ranksComplete: boolean;
}

interface Listing {
  key: string;
  name: string;
  week: string | null;
  rows: { rank: number; previous_rank?: number | null; name: string; slug: string | null }[];
}

/** Ending that can follow a name in a Korean sentence, as in 앤커는 or 부가부의. */
const PARTICLES = '은|는|이|가|을|를|의|와|과|도|로|으로|에서|이나|나|만|보다|처럼|랑|이랑|부터|까지|사|이며|이고|입니다|이에요|예요';
const ENDS = new RegExp(String.raw`^(?:${PARTICLES})?(?![\p{L}\p{N}])`, 'u');
const TRAILING = new RegExp(String.raw`(?<=[\p{L}\p{N}]{2})(?:${PARTICLES})$`, 'u');
const SIZE = /^(?:\d[\d,.]*(?:mah|wh|w|v|ml|l|g|kg|cm|mm|gb|tb|인치|만원|원|년|년식|년형|월|위|개|가지|세대|종|명|대|개월|세|kg대)?|\d+~\d+.*)$/i;

const KIND_WORDS: [RecallCategory, RegExp][] = [
  ['baby', /유모차|카시트|아기|유아|신생아|장난감|완구|기저귀|하이체어/g],
  ['mobility', /자동차|SUV|세단|전기차|하이브리드|승용차|킥보드|자전거|오토바이|차량/gi],
  ['cosmetics', /선크림|선스틱|화장품|클렌징|세럼|크림|샴푸|메이크업|피부/g],
  ['food', /영양제|비타민|유산균|오메가|식품|음료|간식|냉동|캡슐/g],
  ['other', /연고|상비약|의약품|진통제|소화제|감기약|파스/g],
  ['appliances', /보조배터리|충전기|이어폰|가습기|청소기|공기청정기|마사지기|스피커|노트북|가전|전자/g],
  ['household', /침구|베개|매트리스|의자|책상|소파|가구|조명|텐트|캠핑|덤벨|식기|이불/g],
];

/** What the answer is mostly about, or null when it does not say. 현대 is a car only in a text about cars. */
export function kindOfText(text: string): RecallCategory | null {
  const [best] = KIND_WORDS.map(([kind, words]) => ({ kind, count: text.match(words)?.length ?? 0 })).sort((a, b) => b.count - a.count);
  return best?.count ? best.kind : null;
}

/** For a text without any word for the goods: 현대 투싼 is on a vehicle notice, so 현대 means the car maker there. */
function kindOfProduct(index: RecallIndex, text: string): RecallCategory | null {
  for (const [name, , scope] of BRAND_NAMES) {
    if (!scope) continue;
    for (const { index: at } of text.toLowerCase().matchAll(new RegExp(String.raw`(?<![\p{L}\p{N}])${name}(?=\s)`, 'gu'))) {
      const next = /^\s+([^\s,.:;()*]+)/.exec(text.slice(at + name.length))?.[1] ?? '';
      if ([next, next.replace(TRAILING, '')].some((word) => word && matchBrand(index, `${name} ${word}`, [], scope).sameProduct.length)) return scope;
    }
  }
  return null;
}

const plainName = (name: string) => name.replace(/\s*\([^)]*\)/g, '').trim();

/** Rankings of the kind of goods in question. All are weekly reads other pages share, so they rarely cost a request. */
async function listings(client: GenRankClient, kind: RecallCategory | null, keys: string[]): Promise<Listing[]> {
  const found: Listing[] = [];
  for (const key of keys) {
    if (kind && recallCategoryOf({ key }) !== kind) continue;
    const answer = await client.rankings(key);
    if (answer.ok) found.push({ key, name: answer.data.category.name_ko ?? key, week: answer.data.week_start, rows: answer.data.rankings });
  }
  const categories = await client.categories();
  if (categories.ok) found.push(...leaders(categories.data, kind));
  return found;
}

const leaders = ({ categories, meta }: CategoriesResponse, kind: RecallCategory | null): Listing[] =>
  categories
    .filter((category) => (kind ? recallCategoryOf(category) === kind : recallCategoryOf(category)))
    .map((category) => ({
      key: category.key,
      name: category.name_ko ?? category.name_en,
      week: meta.week_start,
      rows: category.leaders.map(({ name, slug }, at) => ({ rank: at + 1, name, slug })),
    }));

const NOT_A_NAME = /[가-힣]용$|[소중대]형|급$|추천|장점|단점|가격|특징|기준|방법|확인|주의|요약|결론|비교|선택|이유|고려|정리|용도|구매|브랜드|제품|모델|종류|순위|정보|참고|안내|질문|답변|좋은|필요|사항|포인트|체크|예산|사용|성능|안전|무게|기능/;

/** Bold text, headings and list leads are where an answer puts names this app has not seen before. */
const leadsOf = (line: string) =>
  [...line.matchAll(/\*\*([^*]+)\*\*/g)].map((match) => match[1] ?? '').concat(/^(?:·|\d+[.)])\s*([^:(\-]{2,30})(?=\s*[:(\-])/.exec(line)?.[1] ?? [])
    .map((lead) => plainName(lead.replace(/^\d+[.)]\s*/, '')).replace(/[:：]\s*$/, '').trim())
    .filter((lead) => lead.length >= 2 && lead.length <= 30 && lead.split(/\s+/).length <= 5 && !NOT_A_NAME.test(lead) && !/[다요까]$|[.!?]/.test(lead));

export async function checkAnswer(
  index: RecallIndex,
  client: GenRankClient,
  lines: string[],
  options: {
    keys: string[];
    kind?: RecallCategory | null;
    /** Names GenRank itself found in the text. With them nothing is searched, and only recalled products are looked up. */
    names?: { name: string; slug: string | null }[];
  },
): Promise<CheckedAnswer> {
  const text = lines.join('\n');
  const kind = options.kind ?? kindOfText(text) ?? kindOfProduct(index, text);
  const scope = kind ?? undefined;
  const lists = await listings(client, kind, options.keys);

  // Names this app knows how to find in a sentence: its own alias table, this week's ranked names and any handed in.
  const known = new Map<string, { slug: string | null; brand: boolean }>();
  for (const [name, , only] of BRAND_NAMES) if (!only || only === kind) known.set(name, { slug: null, brand: true });
  for (const { name, slug } of [...lists.flatMap(({ rows }) => rows), ...(options.names ?? [])]) {
    for (const form of new Set([name, plainName(name)])) {
      const lower = form.toLowerCase();
      if (lower.length >= 2) known.set(lower, { slug: slug ?? known.get(lower)?.slug ?? null, brand: known.get(lower)?.brand ?? !form.includes(' ') });
    }
  }
  const byStart = new Map<string, string[]>();
  for (const name of [...known.keys()].sort((a, b) => b.length - a.length)) byStart.set(name.slice(0, 2), [...(byStart.get(name.slice(0, 2)) ?? []), name]);

  /** A text about power banks may name a stroller too. Only a notice on that very product counts outside the text's own kind of goods. */
  const matched = (name: string) => {
    const match = matchBrand(index, name, [], scope);
    if (!scope || options.kind || match.sameProduct.length) return match;
    const anywhere = matchBrand(index, name);
    return anywhere.sameProduct.length ? anywhere : match;
  };
  const mentions: Mention[] = [];
  const at = new Map<string, number>();
  const spans: Span[] = [];
  const add = (name: string, slug: string | null, line: number, start: number, end: number) => {
    const id = squash(name);
    const before = spans.findLast((span) => span.line === line && span.end <= start);
    if (before && /^\s*[^()·|,]{0,14}\($/.test((lines[line] ?? '').slice(before.end, start))) {
      // 줄즈 에어플러스 (Joolz Aer+) is one product said twice; the spelling that ties to more is the one that counts.
      const told = mentions[before.mention] as Mention;
      const other = matched(name);
      told.slug ??= slug;
      if (told.match.slug === other.slug) {
        if (tierOf(other) < tierOf(told.match) || (told.match.wholeBrand && !other.wholeBrand)) told.match = other;
        spans.push({ line, start, end, mention: before.mention });
        return;
      }
    }
    if (!at.has(id)) {
      at.set(id, mentions.length);
      mentions.push({ name, match: matched(name), slug, place: null });
    }
    spans.push({ line, start, end, mention: at.get(id) as number });
  };

  lines.forEach((line, row) => {
    const lower = line.toLowerCase();
    let from = 0;
    while (from < line.length) {
      const opens = from === 0 || !/[\p{L}\p{N}]/u.test(line[from - 1] ?? '');
      const name = opens ? byStart.get(lower.slice(from, from + 2))?.find((each) => {
        if (!lower.startsWith(each, from)) return false;
        const rest = lower.slice(from + each.length);
        return ENDS.test(rest) || (each.length >= 3 && /^[a-z0-9 .&+-]+$/.test(each) && /^[가-힣]/.test(rest));
      }) : undefined;
      if (!name) {
        from++;
        continue;
      }
      const entry = known.get(name);
      let end = from + name.length;
      let full = line.slice(from, end);
      if (entry?.brand) {
        const stop = nextName(line, end, name);
        const longer = stop === null ? (asTitle(line, from, end) ?? withModel(matched, line, end, full)) : withModel(matched, line.slice(0, stop), end, full);
        if (longer) [end, full] = longer;
      }
      add(full, known.get(full.toLowerCase())?.slug ?? null, row, from, end);
      from = end;
    }
  });

  // Names nobody has listed: a maker on some notice, or one only GenRank's search can recognise.
  const budgetLeft = () => client.budget > 0;
  let ranksComplete = true;
  const asked = new Set<string>();
  for (const [row, line] of lines.entries()) {
    for (const lead of leadsOf(line)) {
      const start = line.indexOf(lead);
      if (start < 0 || asked.has(squash(lead)) || spans.some((span) => span.line === row && span.start < start + lead.length && span.end > start)) continue;
      // 잉글레시나 퀴드3 (Inglesina Quid 3): the spelling in brackets is already known, so this is its Korean name.
      const twin = spans.find((span) => span.line === row && /^\s*\($/.test(line.slice(start + lead.length, span.start)));
      if (twin) {
        (mentions[twin.mention] as Mention).name = lead;
        spans.push({ line: row, start, end: start + lead.length, mention: twin.mention });
        continue;
      }
      asked.add(squash(lead));
      if (matchBrand(index, lead, [], scope).notices.length) {
        add(lead, null, row, start, start + lead.length);
        continue;
      }
      if (options.names) continue;
      if (!budgetLeft()) {
        ranksComplete = false;
        continue;
      }
      const found = await client.searchEntities(lead);
      if (!found.ok) {
        ranksComplete = false;
        continue;
      }
      const same = found.data.entities.find(({ name, aliases }) => [plainName(name), name, ...aliases].some((each) => squash(each) === squash(lead)));
      if (same) add(lead, same.slug, row, start, start + lead.length);
    }
  }
  codesIn(index, text, mentions);
  for (const mention of mentions) {
    // GenRank may spell it Stokke Yoyo³ where the answer writes 스토케 요요3; the notice both are on ties them.
    mention.slug ??= options.names?.find(({ name }) => matchBrand(index, name, [], scope).sameProduct.some((record) => mention.match.sameProduct.includes(record)))?.slug ?? null;
  }
  if (!(await findPlaces(index, client, lists, mentions, scope, Boolean(options.names)))) ranksComplete = false;
  spans.sort((a, b) => a.line - b.line || a.start - b.start);
  return { kind, lines, spans, mentions, ranksComplete };
}

/** Fills in where GenRank ranks each name. Returns false when it could not be asked about every one. */
async function findPlaces(index: RecallIndex, client: GenRankClient, lists: Listing[], mentions: Mention[], scope: RecallCategory | undefined, sparing: boolean): Promise<boolean> {
  let complete = true;
  for (const mention of mentions) {
    mention.place = placeIn(index, lists, mention, scope);
    if (mention.place && squash(plainName(mention.place.name)) === squash(plainName(mention.name))) mention.slug ??= mention.place.slug;
    if (mention.place || (sparing && !mention.match.sameProduct.length)) continue;
    if (client.budget <= 0) {
      complete = false;
      continue;
    }
    let answer = await client.entity(mention.slug ?? entitySlug(brandLabel(mention.match.slug ?? '') ?? mention.name));
    if (!answer.ok && answer.problem === 'not_found' && mention.match.sameProduct.length && client.budget > 0) {
      // 스토케 요요3 is Stokke Yoyo³ there. The search knows both spellings, and the notice both are on confirms it.
      const found = await client.searchEntities(mention.name);
      const alike = found.ok ? found.data.entities.filter(({ name }) => matchBrand(index, name).sameProduct.some((record) => mention.match.sameProduct.includes(record))) : [];
      const same = alike.find(({ name, aliases }) => [name, ...aliases].some((each) => squash(each) === squash(mention.name))) ?? alike[0];
      if (same && client.budget > 0) answer = await client.entity(same.slug ?? same.id);
    }
    if (!answer.ok) {
      if (answer.problem !== 'not_found' && answer.problem !== 'gone') complete = false;
      continue;
    }
    const { entity, categories, meta } = answer.data;
    mention.slug ??= entity.slug;
    const wanted = mention.match.sameProduct[0]?.category ?? scope;
    const homes = categories.filter((category) => recallCategoryOf(category)).sort((a, b) => a.rank - b.rank);
    const home = homes.find((category) => recallCategoryOf(category) === wanted) ?? homes[0];
    if (home) mention.place = { rank: home.rank, category: home.name_ko ?? home.key, key: home.key, name: entity.name, slug: entity.slug, week: meta.week_start };
  }
  return complete;
}

/** The same look-up for names kept in a home box, where there is no sentence to read. */
export async function placeNames(index: RecallIndex, client: GenRankClient, mentions: Mention[], keys: string[]): Promise<boolean> {
  return findPlaces(index, client, await listings(client, null, keys), mentions, undefined, false);
}

const BRAND_KEYS = new Map(BRAND_NAMES.map(([name, key]) => [name, key]));
const JOINS = /^(?:및|그리고|또는|혹은|하고|and|or|&)$/i;
const JOINED = /[\p{L}\p{N}]{2}(?:와|과|이랑|랑|하고|을|를|은|는)$/u;

/** Where the words that can belong to a name end, when the sentence goes on to something else: 부가부 폭스5와 | 스토케 요요3. Null when nothing cuts it short. */
function nextName(line: string, end: number, brand: string): number | null {
  for (const match of line.slice(end).matchAll(/([ \t]+)([^\s]+)/g)) {
    const [whole, , word = ''] = match;
    const start = end + (match.index ?? 0);
    const other = BRAND_KEYS.get(word.toLowerCase()) ?? BRAND_KEYS.get(word.toLowerCase().replace(TRAILING, ''));
    if (JOINS.test(word) || (other && other !== BRAND_KEYS.get(brand))) return start;
    if (JOINED.test(word)) return start + whole.length;
    if (/[,.:;·|()*]/.test(word)) return null;
  }
  return null;
}

/** A name that opens a line, a bold run or a table cell is the whole title up to the next mark: 부가부 버터플라이 2: ... */
function asTitle(line: string, from: number, end: number): [number, string] | null {
  if (!/(?:^|\*\*|[·|,]|\d[.)])\s*$/.test(line.slice(0, from))) return null;
  const rest = /^((?:\s+[^\s:(*|·,]+){1,4})\s*(?:[:(|·,]|\*\*|$)/.exec(line.slice(end))?.[1];
  if (!rest || NOT_A_NAME.test(rest) || /[다요]\.?$/.test(rest)) return null;
  return [end + rest.length, line.slice(from, end + rest.length)];
}

/** 기아 스포티지는 is read as 기아 스포티지, 앤커 보조배터리 as 앤커: more words are taken only when they tell a model. */
function withModel(matched: (name: string) => BrandMatch, line: string, end: number, brand: string): [number, string] | null {
  const ahead = /^(?:[ \t]+[^\s,.:;·|()*"'!?/]+){1,4}/.exec(line.slice(end))?.[0] ?? '';
  const words = [...ahead.matchAll(/[ \t]+([^\s]+)/g)].map((match) => ({ word: match[1] ?? '', until: (match.index ?? 0) + match[0].length }));
  for (let count = words.length; count >= 1; count--) {
    const last = words[count - 1] as { word: string; until: number };
    for (const word of new Set([last.word, last.word.replace(TRAILING, '')])) {
      const name = [brand, ...words.slice(0, count - 1).map((each) => each.word), word].join(' ');
      if (matched(name).sameProduct.length) return [end + last.until - (last.word.length - word.length), name];
    }
  }
  const coded = words.slice(0, 3).findLastIndex(({ word }) => /[A-Za-z0-9]/.test(word) && !SIZE.test(word));
  if (coded < 0) return null;
  const last = words[coded] as { word: string; until: number };
  const word = last.word.replace(TRAILING, '');
  return [end + last.until - (last.word.length - word.length), [brand, ...words.slice(0, coded).map((each) => each.word), word].join(' ')];
}

/** A model code anywhere in the answer counts for a brand the answer also names, never on its own. */
function codesIn(index: RecallIndex, text: string, mentions: Mention[]) {
  const codes = modelCodes(text);
  for (const mention of mentions) {
    const own = [...mention.match.notices, ...mention.match.elsewhere];
    const hits = own.filter((record: RecallRecord) => codes.some((code) => squash(mention.name).includes(squash(code)) && checkModel(record, code).verdict === 'exact'));
    if (hits.length) mention.match = { ...mention.match, sameProduct: [...new Set([...mention.match.sameProduct, ...hits])] };
  }
}

function placeIn(index: RecallIndex, lists: Listing[], mention: Mention, scope: RecallCategory | undefined): Place | null {
  const wanted = squash(plainName(mention.name));
  const places = (same: (name: string) => boolean) =>
    lists.flatMap(({ key, name: category, week, rows }) => rows.filter(({ name }) => same(name)).map(({ rank, previous_rank: previous, name, slug }) => ({ rank, previous, category, key, name, slug, week })));
  const exact = places((name) => squash(plainName(name)) === wanted);
  // 쏘렌토 is what GenRank ranks as 기아 쏘렌토.
  const sameModel = mention.match.product && !exact.length ? places((name) => matchBrand(index, name, [], scope).slug === mention.match.slug && squash(name).endsWith(squash(mention.match.product))) : [];
  const found = exact.length ? exact : sameModel.length ? sameModel : mention.match.slug ? places((name) => matchBrand(index, name, [], scope).slug === mention.match.slug) : [];
  return found.sort((a, b) => a.rank - b.rank)[0] ?? null;
}
