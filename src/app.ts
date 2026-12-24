import { auditCategory, usableAnswers } from './audit.ts';
import { loadRecalls } from './data.ts';
import { GenRankClient, type Failed, type Problem, type Result, type Store } from './genrank/client.ts';
import { measured, outdated, snapshot } from './genrank/snapshot.ts';
import { layeredStore } from './genrank/store.ts';
import type { EntityOverviewResponse } from './genrank/types.ts';
import { ogFallback } from './og.ts';
import { BRAND_GROUPS, brandLabel, entitySlug, isBrandItself } from './recalls/brands.ts';
import { checkModel, findModel, matchBrand, recallCategoryOf, search, type BrandEntry, type RecallIndex } from './recalls/match.ts';
import { CATEGORY_LABEL, TYPE_LABEL, type RecallCategory, type RecallRecord } from './recalls/types.ts';
import { checkAnswer, MOST_TEXT, MOST_UPSTREAM, placeNames, type Mention } from './answer-check.ts';
import { boxCalendar, decodeBox, encodeBox, readLines, type BoxItem } from './box.ts';
import { FRONT_KEYS, NEIGHBOURS, SHORT_KEYS } from './categories.ts';
import { genrankBrand } from './genrank/links.ts';
import { ANSWER_PRESETS, type AnswerPreset } from './presets.ts';
import { answerLines } from './views/answer.ts';
import { boxPage, emptyBoxPage } from './views/box.ts';
import { checkedSheet, checkPage, distinct, type AnswerSource, type Checked } from './views/check.ts';
import { frontCategories, HEADLINE, home } from './views/home.ts';
import { weekMeta, weekPage } from './views/week.ts';
import { findWeek, latestWeek, weekFeed, WEEKS } from './weeks.ts';
import type { Raw } from './views/html.ts';
import { stampCard } from './views/stamp-card.ts';
import { boxFeed, watchBox } from './watch.ts';
import { page, type Frame, type PageMeta } from './views/layout.ts';
import { brandCount, brandPage, categoryPage, kindPage, messagePage, questionPage, recallPage, verdictText, type OtherBrands, type RankedProduct } from './views/pages.ts';
import { agencyOf, dotted, genrankNotice, holder, labelsOf, shorten, titleOf } from './views/parts.ts';

export interface Env {
  ASSETS: Fetcher;
  GENRANK_CACHE?: KVNamespace;
  /** Shared cache for GenRank answers where there is no Workers KV. */
  STORE?: Store;
  /** Address for canonical links, when it differs from the host that was asked. */
  PUBLIC_ORIGIN?: string;
  /** Secret. Set in the host's secret store; read here and nowhere else. */
  GENRANK_API_KEY?: string;
}

interface Context {
  url: URL;
  env: Env;
  index: RecallIndex;
  genrank: GenRankClient;
  frame: Frame;
}

const SECURITY = {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' https://cdn.jsdelivr.net; font-src 'self' https://cdn.jsdelivr.net; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
};

const send = (body: string, type: string, status = 200, cache = 'public, max-age=300') =>
  new Response(body, { status, headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': cache, ...SECURITY } });

const json = (value: unknown, status = 200, cache = 'no-store') =>
  send(JSON.stringify(value), 'application/json', status, cache);
const REUSABLE = 'public, max-age=300';

const show = (context: Context, meta: Omit<PageMeta, 'path'>, body: Raw, options: { status?: number; settled?: boolean } = {}) => {
  const response = send(
    page(context.frame, { ...meta, path: context.url.pathname }, body),
    'text/html',
    options.status ?? 200,
    // A page that shows a GenRank problem must not outlive the problem.
    options.settled === false ? 'no-store' : 'public, max-age=300',
  );
  return meta.hidden ? unlisted(response) : response;
};

/** For pages a search engine should not keep: missing ones, ones that failed, thin ones and personal ones. */
const unlisted = (response: Response) => {
  response.headers.set('x-robots-tag', 'noindex');
  return response;
};

/** Problems that mean there is no such page here, rather than that it cannot be shown right now. */
const NO_PAGE = new Set<Problem>(['not_found', 'gone', 'no_key']);

const settled = (...results: (Result<unknown> | null)[]) => results.every((result) => !result || (result.ok && !result.staleSince));

const isKind = (key: string): key is RecallCategory => Object.hasOwn(CATEGORY_LABEL, key);

const missing = (context: Context, title: string, body: string, notice: Raw | null = null, status = 404) =>
  show(
    context,
    { title: `${title} | 리콜 봉투`, description: body, og: '/og/page/home.png', hidden: true },
    messagePage(title, body, notice),
    { status, settled: false },
  );

async function homeRoute(context: Context): Promise<Response> {
  const { index, genrank, url } = context;
  const query = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
  const [categories, preview] = [await genrank.categories(), await checkPreset(context, ANSWER_PRESETS[0])];
  return show(
    context,
    {
      title: '리콜 봉투: AI 추천 제품과 정부 리콜 공표 대조',
      description: `${HEADLINE}. ChatGPT, Claude, Gemini, 네이버 AI의 답변을 붙여넣으면 제품마다 정부 공표 일치, 같은 브랜드의 다른 제품, 공표 없음을 나눠 알려 드려요.`,
      og: '/og/page/home.png',
    },
    home({ index, categories, week: await genrank.currentWeek(), query, found: query ? search(index, query) : null, preview }),
    { settled: settled(categories) && preview !== null },
  );
}

/** Checks one real answer of this week. Null when GenRank did not give it. */
async function checkPreset({ index, genrank, frame }: Context, preset: AnswerPreset): Promise<(Checked & { source: AnswerSource; text: string }) | null> {
  const question = await genrank.question(preset.question);
  if (!question.ok) return null;
  const said = usableAnswers(question.data).find((each) => each.model_id === preset.model) ?? usableAnswers(question.data)[0];
  if (!said) return null;
  const kind = question.data.question.categories.map((key) => recallCategoryOf({ key })).find(Boolean) ?? null;
  const lines = answerLines(said.response_text);
  const answer = await checkAnswer(index, genrank, lines, { keys: FRONT_KEYS, kind, names: said.entities });
  return {
    answer,
    // As it would be copied off the screen, without markdown.
    text: lines.join('\n').replaceAll('**', ''),
    noticesAt: index.snapshot.to,
    origin: frame.origin,
    source: {
      preset,
      asked: question.data.question.text,
      surface: question.data.models.find(({ model_id }) => model_id === said.model_id)?.name ?? said.model_id,
      week: said.week_start,
    },
  };
}

/** GenRank requests this instance has spent on pasted text, so that strangers cannot use up the day for everyone. */
const pasted = { hour: 0, spent: 0 };
const MOST_AN_HOUR = 60;

async function checkText({ index, genrank, frame }: Context, text: string): Promise<Checked> {
  const hour = Math.floor(Date.now() / 3_600_000);
  if (pasted.hour !== hour) Object.assign(pasted, { hour, spent: 0 });
  const allowed = Math.max(0, Math.min(MOST_UPSTREAM, MOST_AN_HOUR - pasted.spent));
  genrank.budget = allowed;
  const answer = await checkAnswer(index, genrank, answerLines(text), { keys: FRONT_KEYS });
  pasted.spent += allowed - Math.max(0, genrank.budget);
  return { answer, source: null, noticesAt: index.snapshot.to, origin: frame.origin };
}

/** Text out of a JSON body or a plain form post. A string is the text, a number is the status to refuse with. */
async function postedText(request: Request): Promise<string | 400 | 413> {
  if (Number(request.headers.get('content-length')) > MOST_TEXT * 12) return 413;
  const body = await request.text();
  let text: unknown;
  try {
    text = /json/.test(request.headers.get('content-type') ?? '') ? (JSON.parse(body) as { text?: unknown } | null)?.text : new URLSearchParams(body).get('text');
  } catch {
    return 400;
  }
  if (typeof text !== 'string' || text.trim().length < 2) return 400;
  return text.length > MOST_TEXT ? 413 : text;
}

const REFUSED = { 400: '대조할 글이 비어 있어요. AI 답변을 붙여넣어 주세요.', 413: `글이 너무 길어요. ${MOST_TEXT.toLocaleString('ko-KR')}자까지 나눠서 붙여넣어 주세요.` };
const presetIn = (url: URL) => ANSWER_PRESETS.find(({ id }) => id === url.searchParams.get('preset')) ?? null;

async function checkRoute(context: Context, request: Request): Promise<Response> {
  const text = request.method === 'POST' ? await postedText(request) : null;
  const preset = presetIn(context.url);
  const example = !text && preset ? await checkPreset(context, preset) : null;
  const checked = typeof text === 'string' ? await checkText(context, text) : example;
  const problem = typeof text === 'number' ? REFUSED[text] : preset && !example ? '이 답변을 GenRank에서 지금 읽지 못했어요. 잠시 뒤 다시 열거나 가진 답변을 붙여넣어 주세요.' : null;
  return show(
    context,
    {
      title: 'AI 답변 붙여넣고 정부 리콜 공표와 대조하기 | 리콜 봉투',
      description: 'ChatGPT, Claude, Gemini, 네이버 AI가 추천한 글을 붙여넣으면 제품 이름마다 정부 공표 일치, 같은 브랜드 다른 제품, 미발견을 표시해요.',
      og: '/og/page/check.png',
    },
    checkPage({ notices: context.index.snapshot.records.length, checked, text: typeof text === 'string' ? text : (example?.text ?? ''), problem }),
    { status: typeof text === 'number' ? text : problem ? 503 : 200, settled: request.method !== 'POST' && !problem && (checked?.answer.ranksComplete ?? true) },
  );
}

const VERDICT = { same: 'same_product', brand: 'same_brand_other_product', clear: 'not_found_in_this_table' } as const;

async function checkAnswerApi(context: Context, request: Request): Promise<Response> {
  const { url, index } = context;
  const preset = presetIn(url);
  if (request.method !== 'POST' && !preset) {
    return json({
      use: 'POST {"text": "AI 답변"} 또는 GET ?preset=stroller',
      presets: ANSWER_PRESETS.map(({ id, say }) => ({ id, say, url: `/api/check-answer?preset=${id}` })),
      most_characters: MOST_TEXT,
      stored: false,
      notices: index.snapshot.records.length,
    }, 200, REUSABLE);
  }
  const text = request.method === 'POST' ? await postedText(request) : null;
  if (typeof text === 'number') return json({ error: REFUSED[text] }, text);
  const example = text === null && preset ? await checkPreset(context, preset) : null;
  const checked = text === null ? example : await checkText(context, text);
  if (!checked) return json({ error: '이 답변을 GenRank에서 지금 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.' }, 503);
  const { answer } = checked;
  return json({
    source: 'GenRank.com',
    stored: false,
    snapshot: index.snapshot.collected_at_kst,
    kind: answer.kind,
    ranks_complete: answer.ranksComplete,
    ...(example ? { text: example.text, question: example.source.asked, surface: example.source.surface } : {}),
    mentions: distinct(answer.mentions).map(({ name, match, place, slug }) => ({
      name,
      verdict: VERDICT[labelsOf(match)[0]?.tone ?? 'clear'],
      labels: labelsOf(match).map((label) => label.text),
      notices: [...match.sameProduct, ...match.notices.filter((record) => !match.sameProduct.includes(record)), ...match.elsewhere].slice(0, 5).map((record) => ({
        id: record.id, product_name: record.product_name, published_date: record.published_date, names_this_product: match.sameProduct.includes(record), url: `/recall/${record.id}`, official_url: record.official_url,
      })),
      genrank: place ? { rank: place.rank, category: place.category, name: place.name, week_start: place.week, url: place.slug && genrankBrand(place.slug) } : slug ? { rank: null, url: genrankBrand(slug) } : null,
    })),
    html: String(checkedSheet(checked)),
  }, 200, text === null && answer.ranksComplete ? REUSABLE : 'no-store');
}

/** A box with everything known about it this week. The page, the feed and the picture all read it here. */
async function openBox({ index, genrank }: Context, items: BoxItem[]) {
  const lines = readLines(index, items);
  const mentions: Mention[] = lines.map(({ name, match }) => ({ name, match, slug: null, place: null }));
  genrank.budget = MOST_UPSTREAM;
  const ranksComplete = await placeNames(index, genrank, mentions, FRONT_KEYS);
  const week = (await genrank.currentWeek()) ?? latestWeek.week_start;
  return { lines, mentions, ranksComplete, watch: watchBox(lines, mentions, week, index.snapshot.to) };
}

const CUT = '보관함 주소가 잘렸어요. /box 에서 다시 만들어 주세요.';

/** Without a box this is the site's weekly record; with one it is that box's own changes. */
async function feedRoute(context: Context): Promise<Response> {
  const code = context.url.searchParams.get('b');
  const { origin } = context.frame;
  if (!code) return send(weekFeed(origin, WEEKS, '/feed.xml'), 'application/rss+xml');
  const items = decodeBox(code);
  if (!items) return json({ error: CUT }, 400);
  const { watch, ranksComplete } = await openBox(context, items);
  return unlisted(send(boxFeed(watch, encodeBox(items), origin, context.index.snapshot.collected_at_kst), 'application/rss+xml', 200, ranksComplete ? REUSABLE : 'no-store'));
}

async function stampCardApi(context: Context): Promise<Response> {
  const code = context.url.searchParams.get('b');
  const items = code ? decodeBox(code) : null;
  if (!items) return json({ error: code ? CUT : 'b에 보관함 주소의 코드를 넣어 주세요.' }, 400);
  const { lines, mentions, watch, ranksComplete } = await openBox(context, items);
  // A rank that belongs to another product of the brand is shown under that product's name.
  const ranks = mentions.map(({ name, place }) => place && `${shorten(place.name === name ? place.category : place.name, 16)} ${place.rank}위`);
  const card = stampCard({ lines, ranks, noticesAt: context.index.snapshot.to, week: watch.week, host: new URL(context.frame.origin).host });
  return unlisted(send(card, 'image/svg+xml', 200, ranksComplete ? REUSABLE : 'no-store'));
}

async function boxRoute(context: Context): Promise<Response> {
  const { url, index, frame } = context;
  const given = url.searchParams.get('b');
  const items = given ? decodeBox(given) : null;
  if (!items) {
    return show(context, {
      title: '우리 집 제품 점검표와 매주 리콜 알림 | 리콜 봉투',
      description: '집에 있는 제품을 넣으면 정부 리콜·회수 공표와 대조한 점검표 주소와 매주 월요일 캘린더 알림을 만들어요. 로그인과 서버 저장이 없어요.',
      og: '/og/page/box.png',
      hidden: given !== null,
    }, emptyBoxPage(given !== null));
  }
  const { lines, mentions, ranksComplete, watch } = await openBox(context, items);
  return show(
    context,
    { title: `우리 집 제품 ${lines.length}개 점검표 | 리콜 봉투`, description: `집에 있는 제품 ${lines.length}개를 정부 리콜·회수 공표와 대조한 점검표예요.`, og: '/og/page/box.png', hidden: true },
    boxPage({ lines, mentions, ranksComplete, code: encodeBox(items), collectedAt: index.snapshot.collected_at_kst, origin: frame.origin, watch }),
    { settled: ranksComplete },
  );
}

function boxCalendarRoute({ url, index, frame }: Context): Response {
  const code = url.searchParams.get('b');
  // Without a box the address still gives the weekly reminder, so it can be subscribed to before anything is kept.
  const items = code ? decodeBox(code) : [];
  if (!items) return json({ error: CUT }, 400);
  const body = boxCalendar({ lines: readLines(index, items), code: encodeBox(items), origin: frame.origin, collectedAt: index.snapshot.collected_at_kst, weekStart: latestWeek.week_start });
  const response = unlisted(send(body, 'text/calendar'));
  response.headers.set('content-disposition', 'inline; filename="recall-envelope.ics"');
  return response;
}

function weekRoute(context: Context, id: string): Response {
  const week = findWeek(id);
  if (!week) return missing(context, '아직 기록하지 않은 주예요', `가장 최근 기록은 ${latestWeek.week}주예요. 위 메뉴의 주간 기록에서 볼 수 있어요.`);
  return show(context, { ...weekMeta(week), og: '/og/page/week.png' }, weekPage(week));
}

async function categoryRoute(context: Context, key: string): Promise<Response> {
  const { index, genrank, url } = context;
  if (isKind(key)) {
    const count = index.snapshot.records.filter((record) => record.category === key).length;
    return show(
      context,
      {
        title: `${CATEGORY_LABEL[key]} 정부 리콜·회수 공표 ${count.toLocaleString('ko-KR')}건 | 리콜 봉투`,
        description: `2024년부터 ${dotted(index.snapshot.to)}까지 공표된 ${CATEGORY_LABEL[key]} 리콜·회수 ${count}건을 공표일, 대상 모델, 사유, 원문 링크와 함께 봐요.`,
        og: `/og/category/${key}.png`,
      },
      kindPage(key, index, Number(url.searchParams.get('page')) || 1),
    );
  }
  const rankings = await genrank.rankings(key);
  if (!rankings.ok) {
    const status = NO_PAGE.has(rankings.problem) ? 404 : 503;
    return missing(context, '이 카테고리의 AI 추천 순위를 보여 드릴 수 없어요', '정부 공표만 보려면 첫 화면에서 종류를 골라 주세요.', genrankNotice(rankings), status);
  }
  const audit = await auditCategory(genrank, index, rankings.data);
  return show(
    context,
    {
      title: `${audit.name} AI 추천 상위 ${audit.rows.length}개의 정부 리콜 공표 대조 | 리콜 봉투`,
      description: `AI 추천 ${brandCount(audit)}, 공표에 제품 이름까지 있는 것은 ${audit.sameProduct.length}개예요. AI 답변 ${audit.answers}건 중 리콜을 말한 답변은 ${audit.answersWithRecallWords}건이에요.`,
      og: `/og/category/${encodeURIComponent(key)}.png`,
    },
    categoryPage(audit),
    { settled: settled(rankings, audit.answersResult) },
  );
}

const KNOWN_BRANDS = new Set(BRAND_GROUPS.map((group) => group.key));

async function brandRoute(context: Context, slug: string): Promise<Response> {
  const { index, genrank, url } = context;
  const entry = index.brands.get(slug) ?? null;
  const label = entry?.label ?? brandLabel(slug) ?? null;
  // Thousands of small sellers appear only on notices. Asking GenRank about each would spend the daily quota on nothing.
  const entity = entry && !KNOWN_BRANDS.has(slug) ? UNRANKED : await findEntity(genrank, slug, label);
  const matched = entry ?? (entity.ok ? brandEntryFor(index, entity.data.entity.name, entity.data.entity.aliases) : null);
  if (!matched && !entity.ok && !KNOWN_BRANDS.has(slug)) {
    const waiting = !NO_PAGE.has(entity.problem);
    return missing(context, '이 브랜드를 찾지 못했어요', '정부 공표에도 GenRank 순위에도 없는 이름이에요. 다른 표기로 찾아보세요.', waiting ? genrankNotice(entity) : null, waiting ? 503 : 404);
  }
  const name = matched?.label ?? (entity.ok ? entity.data.entity.name : null) ?? label ?? slug;
  const model = (url.searchParams.get('model') ?? '').trim().slice(0, 60);
  const notices = matched?.notices ?? [];
  const latest = notices[0];
  const hit = model
    ? (notices.map((record) => ({ record, check: checkModel(record, model) })).find(({ check }) => check.verdict === 'exact') ??
      notices.map((record) => ({ record, check: checkModel(record, model) })).find(({ check }) => check.verdict === 'prefix') ??
      null)
    : null;

  const products = matched && KNOWN_BRANDS.has(matched.slug) ? await rankedProducts(context, matched) : [];
  const homes = entity.ok
    ? entity.data.categories.filter((home) => recallCategoryOf(home)).sort((x, y) => Number(FRONT_KEYS.includes(y.key)) - Number(FRONT_KEYS.includes(x.key)) || x.rank - y.rank)
    : [];
  const compare = products[0]?.key ?? homes[0]?.key ?? (latest ? neighbourOf(latest) : null);
  const others = compare ? await brandsWithoutNotices(context, compare, name) : null;
  return show(
    context,
    {
      title: `${name} 리콜·회수 공표 ${notices.length}건과 대상 모델 | 리콜 봉투`,
      description: latest
        ? `${name} 관련 정부 공표 ${notices.length}건. 최근 공표 ${dotted(latest.published_date)} ${shorten(latest.product_name, 40)}. 모델명과 제조번호로 내 제품이 대상인지 대조해요.`
        : `${name} 이름으로 2024년 이후 스냅샷에 올라온 정부 공표가 없어요. 같은 카테고리 브랜드와 비교해 보세요.`,
      og: `/og/brand/${encodeURIComponent(slug)}.png`,
      // Nothing on record and nothing ranked leaves a page with no answer on it. A rank not read yet is no reason to hide it.
      hidden: !notices.length && !products.length && !homes.length && (entity.ok || entity.problem === 'not_found' || entity.problem === 'gone'),
    },
    brandPage({
      label: name,
      slug: matched?.slug ?? slug,
      entry: matched,
      // Most brands on government notices are simply not ranked, which needs no banner.
      entity: !entity.ok && (entity.problem === 'not_found' || products.length > 0) ? null : entity,
      homes,
      products,
      others,
      week: context.frame.edition?.week ?? null,
      model,
      hit,
      url: `${context.frame.origin}/brand/${encodeURIComponent(matched?.slug ?? slug)}`,
      noticesAt: index.snapshot.to,
    }),
    { settled: entity.ok ? !entity.staleSince : entity.problem === 'not_found' || entity.problem === 'no_key' },
  );
}

const neighbourOf = (record: RecallRecord) =>
  /배터리|충전|직류전원|어댑터/.test(record.product_name) && record.category === 'appliances' ? 'products-electronics-power' : NEIGHBOURS[record.category];

/** GenRank often ranks a brand's products rather than the brand, so the front categories are read for them. */
async function rankedProducts({ genrank, index }: Context, brand: BrandEntry): Promise<RankedProduct[]> {
  const kinds = new Set(brand.notices.map((record) => record.category));
  const found: RankedProduct[] = [];
  for (const key of FRONT_KEYS) {
    const scope = recallCategoryOf({ key });
    if (!scope || !kinds.has(scope)) continue;
    const rankings = await genrank.rankings(key);
    if (!rankings.ok) continue;
    for (const rank of rankings.data.rankings) {
      const match = matchBrand(index, rank.name, [], scope);
      if (match.slug === brand.slug) found.push({ key, category: rankings.data.category.name_ko ?? key, rank, match, week: rankings.data.week_start });
    }
  }
  return found.sort((a, b) => a.rank.rank - b.rank.rank).slice(0, 4);
}

async function brandsWithoutNotices({ genrank, index }: Context, key: string, except: string): Promise<OtherBrands | null> {
  const rankings = await genrank.rankings(key);
  if (!rankings.ok) return null;
  const { category, week_start } = rankings.data;
  const scope = recallCategoryOf(category) ?? undefined;
  const rows = rankings.data.rankings
    .map((rank) => ({ rank, match: matchBrand(index, rank.name, [], scope), naming: [], warning: [] }))
    .filter(({ rank, match }) => match.notices.length + match.elsewhere.length === 0 && rank.name !== except);
  return { rows, categoryName: category.name_ko ?? key, week: week_start };
}

const UNRANKED: Failed = { ok: false, problem: 'not_found', retryAfter: null };

/** Our key (anker) and GenRank's slug (앤커) can differ, so a miss is followed by one search on the brand's name. */
async function findEntity(genrank: GenRankClient, slug: string, label: string | null): Promise<Result<EntityOverviewResponse>> {
  const first = await genrank.entity(label ? entitySlug(label) : slug);
  if (first.ok && KNOWN_BRANDS.has(slug) && !isBrandItself(first.data.entity.name, slug)) return UNRANKED;
  if (first.ok || first.problem !== 'not_found' || !label) return first;
  const search = await genrank.searchEntities(label);
  if (!search.ok) return search;
  const same = search.data.entities.find(({ name }) => isBrandItself(name, slug));
  return same ? genrank.entity(same.slug ?? same.id) : UNRANKED;
}

const brandEntryFor = (index: RecallIndex, name: string, aliases: string[]) => {
  const match = matchBrand(index, name, aliases);
  return match.slug ? (index.brands.get(match.slug) ?? null) : null;
};

async function questionRoute(context: Context, slug: string): Promise<Response> {
  const { index, genrank } = context;
  const result = await genrank.question(slug);
  if (!result.ok) {
    const status = NO_PAGE.has(result.problem) ? 404 : 503;
    return missing(context, 'AI 답변을 보여 드릴 수 없어요', '질문이 바뀌었거나 답변을 아직 읽지 못했어요.', genrankNotice(result), status);
  }
  const { data } = result;
  const scope = data.question.categories.map((key) => recallCategoryOf({ key })).find(Boolean) ?? undefined;
  // data.entities covers four weeks; the page speaks only of the answers it shows.
  const named = new Map(usableAnswers(data).flatMap((answer) => answer.entities).map((entity) => [entity.id, entity]));
  const brands = [...named.values()].map((entity) => ({ ...entity, match: matchBrand(index, entity.name, [], scope) }));
  const makers = new Set(brands.filter(({ match }) => match.notices.length).map(({ match }) => match.slug)).size;
  return show(
    context,
    {
      title: `"${shorten(data.question.text, 40)}" AI 답변과 정부 공표 대조 | 리콜 봉투`,
      description: `"${data.question.text}"에 AI가 답한 이름 ${brands.length}개 중 정부 공표가 있는 브랜드는 ${makers}곳이에요. AI 답변 원문과 공표 원문을 나란히 봐요.`,
      og: `/og/question/${encodeURIComponent(slug)}.png`,
    },
    questionPage(data, result, brands),
    { settled: settled(result) },
  );
}

async function recallRoute(context: Context, id: string): Promise<Response> {
  const { index, url } = context;
  const record = index.byId.get(id);
  if (!record) return missing(context, '이 공표를 찾지 못했어요', '번호가 바뀌었거나 수집 기간 밖의 공표예요.');
  const model = (url.searchParams.get('model') ?? '').trim().slice(0, 60);
  const brand = record.brand_keys.map((key) => index.brands.get(key)).find(Boolean);
  const others = await brandsWithoutNotices(context, neighbourOf(record), brand?.label ?? '');
  const related = (brand?.notices ?? []).filter((other) => other.id !== id);
  return show(
    context,
    {
      title: `${titleOf(record, 44)} 리콜 공표 ${dotted(record.published_date)} (${record.id}) | 리콜 봉투`,
      description: `${dotted(record.published_date)} ${agencyOf(record)} 공표, ${TYPE_LABEL[record.recall_type]}. ${shorten(record.hazard_summary || '사유는 공표 원문에 있어요.', 90)}`,
      og: `/og/recall/${record.id}.png`,
    },
    recallPage(record, model, model ? checkModel(record, model) : null, related, brand, others, { url: context.frame.origin + url.pathname, noticesAt: index.snapshot.to }),
  );
}

const loc = (origin: string, path: string, lastmod?: string) =>
  `<url><loc>${origin}${path.replace(/&/g, '&amp;')}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;

async function sitemap({ index, genrank, frame }: Context): Promise<Response> {
  const { origin } = frame;
  const urls = [loc(origin, '/', index.snapshot.to), loc(origin, '/check'), loc(origin, '/box'), ...WEEKS.map(({ week, recorded_at }) => loc(origin, `/week/${week}`, recorded_at.slice(0, 10)))];
  for (const kind of Object.keys(CATEGORY_LABEL)) urls.push(loc(origin, `/category/${kind}`, index.snapshot.to));
  const categories = await genrank.categories();
  if (categories.ok) {
    const week = (await genrank.currentWeek()) ?? undefined;
    const front = frontCategories(categories.data.categories);
    // Pages whose leading brands have a notice; a crawler following all 900 categories would use up the daily quota.
    const telling = categories.data.categories.filter((category) => {
      const scope = recallCategoryOf(category);
      return scope && category.leaders.some((leader) => matchBrand(index, leader.name, [], scope).notices.length);
    });
    for (const { key } of new Set([...front, ...telling])) urls.push(loc(origin, `/category/${encodeURIComponent(key)}`, week));
    for (const listed of await Promise.all(front.map(({ key }) => genrank.questions(key)))) {
      if (!listed.ok) continue;
      for (const { slug } of listed.data.questions) urls.push(loc(origin, `/question/${encodeURIComponent(slug)}`, week));
    }
  }
  for (const brand of index.brands.values()) {
    if (brand.notices.length) urls.push(loc(origin, `/brand/${encodeURIComponent(brand.slug)}`, brand.notices[0]?.published_date));
  }
  for (const record of index.snapshot.records) urls.push(loc(origin, `/recall/${record.id}`, record.published_date));
  return send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    'application/xml',
    200,
    'public, max-age=3600',
  );
}

/** Serves the card drawn for this page, or the one drawn for its kind of notice. */
async function og({ url, env, index }: Context, kind: string, slug: string): Promise<Response> {
  for (const path of [url.pathname, ogFallback(index, kind, slug)]) {
    const image = path && (await env.ASSETS.fetch(new Request(url.origin + path)));
    if (image && image.ok) {
      return new Response(image.body, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400', ...SECURITY } });
    }
  }
  return json({ error: '없는 이미지예요.' }, 404);
}

function checkModelApi({ url, index }: Context): Response {
  const brand = (url.searchParams.get('brand') ?? '').trim().slice(0, 80);
  const model = (url.searchParams.get('model') ?? '').trim().slice(0, 60);
  const recall = url.searchParams.get('recall') ?? '';
  if (!brand && model.replace(/[^\p{L}\p{N}]/gu, '').length < 3) return json({ error: 'brand 또는 세 글자 이상의 model이 필요해요.' }, 400);
  const base = { brand, model, snapshot: index.snapshot.collected_at_kst };
  if (recall) {
    const record = index.byId.get(recall);
    if (!record) return json({ error: '공표를 찾지 못했어요.' }, 404);
    const check = checkModel(record, model);
    return json({ ...base, verdict: check.verdict, matched: check.matched, html: String(verdictText(check, record)), hits: [] }, 200, REUSABLE);
  }
  const match = brand ? matchBrand(index, brand) : null;
  const hits = model ? findModel(index, model, brand) : [];
  return json({
    ...base,
    verdict: hits[0]?.check.verdict ?? (model ? 'none' : 'brand_only'),
    brand_slug: match?.slug ?? null,
    brand_notices: match?.notices.length ?? null,
    latest_notice: match?.notices[0]?.published_date ?? null,
    hits: hits.map(({ record, check }) => ({
      id: record.id,
      product_name: record.product_name,
      holder: holder(record),
      published_date: record.published_date,
      recall_type: record.recall_type,
      verdict: check.verdict,
      matched: check.matched,
      url: `/recall/${record.id}?model=${encodeURIComponent(model)}`,
      official_url: record.official_url,
    })),
  }, 200, REUSABLE);
}

async function runsApi({ genrank }: Context): Promise<Response> {
  const runs = await genrank.runs();
  if (!runs.ok) return json({ mode: genrank.mode, problem: runs.problem, retry_after: runs.retryAfter }, runs.problem === 'no_key' ? 200 : 503);
  return json({ mode: genrank.mode, week_start: await genrank.currentWeek(), methodology_version: runs.data.meta.methodology_version, stale_since: runs.staleSince, runs: runs.data.runs }, 200, runs.staleSince ? 'no-store' : REUSABLE);
}

async function diagnoseApi({ genrank, index, env }: Context): Promise<Response> {
  const runs = await genrank.runs();
  return json({
    genrank: {
      mode: genrank.mode,
      reachable: runs.ok,
      problem: runs.ok ? null : runs.problem,
      stale_since: runs.ok ? runs.staleSince : null,
      week_start: runs.ok ? await genrank.currentWeek() : null,
    },
    recalls: {
      count: index.snapshot.records.length,
      collected_at_kst: index.snapshot.collected_at_kst,
      sources: index.snapshot.sources.map(({ portal, status, kept }) => ({ portal, status, kept })),
    },
    kv: Boolean(env.GENRANK_CACHE),
    shared_cache: Boolean(env.STORE ?? env.GENRANK_CACHE),
  });
}

/** Short addresses people can say or type. They answer with the full page, whose canonical link names the full address. */
function longPath(path: string): string | null {
  const [, kind, name] = /^\/(q|category)\/([^/]+)$/.exec(path) ?? [];
  if (kind === 'q') return `/question/${name}`;
  const key = kind && name && Object.hasOwn(SHORT_KEYS, name) ? SHORT_KEYS[name] : null;
  return key ? `/category/${key}` : null;
}

async function route(context: Context, request: Request): Promise<Response> {
  const { url, index } = context;
  const short = longPath(url.pathname);
  if (short) return route({ ...context, url: new URL(short + url.search, url) }, request);
  const [head = '', ...rest] = url.pathname.split('/').filter(Boolean).map(decodeSegment);
  const tail = rest.join('/');
  if (url.pathname === '/') return homeRoute(context);
  if (url.pathname === '/robots.txt') return send(`User-agent: *\nAllow: /\n\nSitemap: ${context.frame.origin}/sitemap.xml\n`, 'text/plain');
  if (url.pathname === '/sitemap.xml') return sitemap(context);
  if (head === 'category' && tail) return categoryRoute(context, tail);
  if (head === 'brand' && tail) return brandRoute(context, tail);
  if (head === 'question' && tail) return questionRoute(context, tail);
  if (head === 'recall' && tail) return recallRoute(context, tail);
  if (url.pathname === '/check') return checkRoute(context, request);
  if (url.pathname === '/box') return boxRoute(context);
  if (url.pathname === '/box.ics') return boxCalendarRoute(context);
  if (url.pathname === '/week') return new Response(null, { status: 302, headers: { location: `/week/${latestWeek.week}`, 'cache-control': 'no-store' } });
  if (url.pathname === '/feed.xml') return feedRoute(context);
  if (url.pathname === '/week/rss.xml') return send(weekFeed(context.frame.origin), 'application/rss+xml');
  if (head === 'week' && tail) return weekRoute(context, tail);
  if (head === 'og' && rest.length >= 2 && tail.endsWith('.png')) return og(context, rest[0] ?? '', rest.slice(1).join('/').slice(0, -4));
  if (head === 'api') {
    if (tail === 'health') return json({ ok: true, notices: index.snapshot.records.length });
    if (tail === 'stamp-card') return stampCardApi(context);
    if (tail === 'runs') return runsApi(context);
    if (tail === 'check-model') return checkModelApi(context);
    if (tail === 'check-answer') return checkAnswerApi(context, request);
    if (tail === 'diagnose') return diagnoseApi(context);
    return json({ error: '없는 경로예요.' }, 404);
  }
  return missing(context, '이 주소에는 페이지가 없어요', '주소를 다시 확인하거나 첫 화면에서 찾아보세요.');
}

const decodeSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

const edgeCache = () => (typeof caches === 'undefined' ? undefined : caches.default);

/** Answers one request. Tests hand in documented-shape GenRank answers; the deployed Worker never does. */
export async function respond(request: Request, env: Env, fixtures?: (path: string) => unknown): Promise<Response> {
  const url = new URL(request.url);
  const takesPosts = url.pathname === '/check' || url.pathname === '/api/check-answer';
  if (request.method !== 'GET' && request.method !== 'HEAD' && !(takesPosts && request.method === 'POST')) return json({ error: takesPosts ? 'GET과 POST만 받아요.' : 'GET만 받아요.' }, 405);
  try {
    const index = await loadRecalls(env.GENRANK_CACHE);
    const genrank = new GenRankClient({
      apiKey: env.GENRANK_API_KEY,
      store: env.STORE ?? layeredStore(env.GENRANK_CACHE, edgeCache()),
      snapshot: { read: measured, readAt: snapshot.read_at, outdated },
      fixtures,
    });
    const frame = {
      origin: env.PUBLIC_ORIGIN ?? url.origin,
      sample: genrank.mode === 'fixture',
      collectedAt: index.snapshot.collected_at_kst,
      // Machine routes and images carry no footer, so they skip this read.
      edition: /^\/(?:api|og|robots|sitemap|box\.ics|feed\.xml|week\/rss)/.test(url.pathname) ? null : await genrank.edition(),
    };
    const response = await route({ url, env, index, genrank, frame }, request);
    return response.status >= 400 ? unlisted(response) : response;
  } catch (error) {
    console.error('request failed', url.pathname, error);
    return unlisted(send('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>잠시 열 수 없어요 | 리콜 봉투</title><h1>잠시 열 수 없어요</h1><p>조금 뒤 새로고침해 주세요.</p><p><a href="/">첫 화면으로</a></p></html>', 'text/html', 500, 'no-store'));
  }
}
