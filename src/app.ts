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
import { FRONT_KEYS, frontCategories, HEADLINE, home } from './views/home.ts';
import type { Raw } from './views/html.ts';
import { page, type Frame, type PageMeta } from './views/layout.ts';
import { brandPage, categoryPage, kindPage, messagePage, questionPage, recallPage, verdictText, type OtherBrands, type RankedProduct } from './views/pages.ts';
import { agencyOf, dotted, genrankNotice, holder, shorten } from './views/parts.ts';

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
    "default-src 'self'; script-src 'self'; style-src 'self' https://cdn.jsdelivr.net; font-src 'self' https://cdn.jsdelivr.net; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
};

const send = (body: string, type: string, status = 200, cache = 'public, max-age=300') =>
  new Response(body, { status, headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': cache, ...SECURITY } });

const json = (value: unknown, status = 200, cache = 'no-store') =>
  send(JSON.stringify(value), 'application/json', status, cache);
const REUSABLE = 'public, max-age=300';

const show = (context: Context, meta: Omit<PageMeta, 'path'>, body: Raw, options: { status?: number; settled?: boolean } = {}) =>
  send(
    page(context.frame, { ...meta, path: context.url.pathname }, body),
    'text/html',
    options.status ?? 200,
    // A page that shows a GenRank problem must not outlive the problem.
    options.settled === false ? 'no-store' : 'public, max-age=300',
  );

/** Problems that mean there is no such page here, rather than that it cannot be shown right now. */
const NO_PAGE = new Set<Problem>(['not_found', 'gone', 'no_key']);

const settled = (...results: (Result<unknown> | null)[]) => results.every((result) => !result || (result.ok && !result.staleSince));

const isKind = (key: string): key is RecallCategory => Object.hasOwn(CATEGORY_LABEL, key);

const missing = (context: Context, title: string, body: string, notice: Raw | null = null, status = 404) =>
  show(
    context,
    { title: `${title} | 리콜 봉투`, description: body, og: '/og/page/home.png' },
    messagePage(title, body, notice),
    { status, settled: false },
  );

async function homeRoute(context: Context): Promise<Response> {
  const { index, genrank, url } = context;
  const query = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
  const categories = await genrank.categories();
  return show(
    context,
    {
      title: '리콜 봉투: AI 추천 브랜드와 정부 리콜 공표 대조',
      description: HEADLINE,
      og: '/og/page/home.png',
    },
    home({ index, categories, week: await genrank.currentWeek(), query, found: query ? search(index, query) : null }),
    { settled: settled(categories) },
  );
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
  const count = audit.withNotices.length;
  return show(
    context,
    {
      title: `${audit.name} AI 추천 상위 ${audit.rows.length}개의 정부 리콜 공표 대조 | 리콜 봉투`,
      description: `AI 추천 상위 ${audit.rows.length}개 중 ${count}개는 2024년 이후 정부 공표가 있는 브랜드예요. AI 답변 ${audit.answers}건 중 리콜을 말한 답변은 ${audit.answersWithRecallWords}건이에요.`,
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
    }),
    { settled: entity.ok ? !entity.staleSince : entity.problem === 'not_found' || entity.problem === 'no_key' },
  );
}

/** GenRank category read beside a notice, one per kind so that thousands of notices share a few weekly calls. */
export const NEIGHBOURS: Record<RecallCategory, string> = {
  appliances: 'products-home-air',
  baby: 'products-baby-strollers',
  mobility: 'products-vehicles-suvs',
  food: 'products-food',
  cosmetics: 'products-beauty-skincare',
  household: 'products-home',
  other: 'products-health',
};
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
      if (matchBrand(index, rank.name, [], scope).slug === brand.slug) found.push({ key, category: rankings.data.category.name_ko ?? key, rank, week: rankings.data.week_start });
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
  const found = brands.filter((brand) => brand.match.notices.length).length;
  return show(
    context,
    {
      title: `"${shorten(data.question.text, 40)}" AI 답변과 정부 공표 대조 | 리콜 봉투`,
      description: `"${data.question.text}"에 AI가 추천한 ${brands.length}개 중 ${found}개는 정부 공표가 있는 브랜드예요. AI 답변 원문과 공표 원문을 나란히 봐요.`,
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
      title: `${holder(record)} ${shorten(record.product_name, 44)} 리콜 공표 ${dotted(record.published_date)} (${record.id}) | 리콜 봉투`,
      description: `${dotted(record.published_date)} ${agencyOf(record)} 공표, ${TYPE_LABEL[record.recall_type]}. ${shorten(record.hazard_summary || '사유는 공표 원문에 있어요.', 90)}`,
      og: `/og/recall/${record.id}.png`,
    },
    recallPage(record, model, model ? checkModel(record, model) : null, related, brand, others),
  );
}

const loc = (origin: string, path: string, lastmod?: string) =>
  `<url><loc>${origin}${path.replace(/&/g, '&amp;')}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;

async function sitemap({ index, genrank, frame }: Context): Promise<Response> {
  const { origin } = frame;
  const urls = [loc(origin, '/', index.snapshot.to)];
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

async function route(context: Context): Promise<Response> {
  const { url, index } = context;
  const [head = '', ...rest] = url.pathname.split('/').filter(Boolean).map(decodeSegment);
  const tail = rest.join('/');
  if (url.pathname === '/') return homeRoute(context);
  if (url.pathname === '/robots.txt') return send(`User-agent: *\nAllow: /\n\nSitemap: ${context.frame.origin}/sitemap.xml\n`, 'text/plain');
  if (url.pathname === '/sitemap.xml') return sitemap(context);
  if (head === 'category' && tail) return categoryRoute(context, tail);
  if (head === 'brand' && tail) return brandRoute(context, tail);
  if (head === 'question' && tail) return questionRoute(context, tail);
  if (head === 'recall' && tail) return recallRoute(context, tail);
  if (head === 'og' && rest.length >= 2 && tail.endsWith('.png')) return og(context, rest[0] ?? '', rest.slice(1).join('/').slice(0, -4));
  if (head === 'api') {
    if (tail === 'health') return json({ ok: true, notices: index.snapshot.records.length });
    if (tail === 'runs') return runsApi(context);
    if (tail === 'check-model') return checkModelApi(context);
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
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'GET만 받아요.' }, 405);
  const url = new URL(request.url);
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
      edition: /^\/(?:api|og|robots|sitemap)/.test(url.pathname) ? null : await genrank.edition(),
    };
    return await route({ url, env, index, genrank, frame });
  } catch (error) {
    console.error('request failed', url.pathname, error);
    return send('<!doctype html><html lang="ko"><meta charset="utf-8"><title>잠시 열 수 없어요 | 리콜 봉투</title><h1>잠시 열 수 없어요</h1><p>조금 뒤 새로고침해 주세요.</p><p><a href="/">첫 화면으로</a></p></html>', 'text/html', 500, 'no-store');
  }
}
