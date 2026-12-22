#!/usr/bin/env node
// Measures how often brands GenRank ranks also appear on government recall notices,
// and how often the AI answers behind those ranks bring a recall up.
//
//   node scripts/match_recalls.mjs --dry-run              offline: sample rankings, real recall snapshot
//   GENRANK_API_KEY=... node scripts/match_recalls.mjs    live: writes bench/recall-match-report.json
//   Options: --categories=N (default: every consumer category)  --top=20
//
// Scope: rankings of every leaf product category that recalls can apply to, then every active question in each
// category where a ranked brand has a notice. Questions that make safety or trust a condition are read as a second,
// separate group with the same detector.
//
// Writes bench/answers.json (what each answer names, without its text) and bench/recall-match-report.json.
// scripts/bench.mjs repeats the second from the first without a key.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { asksForSafety, readAnswers, usableAnswers } from '../src/audit.ts';
import { GenRankClient, LIST_PAGE } from '../src/genrank/client.ts';
import { genrankFixture } from '../tests/fixtures/genrank.ts';
import { genrankBrand, genrankCategory, genrankQuestion, weekLabel } from '../src/genrank/links.ts';
import { buildIndex, countByType, matchBrand, recallCategoryOf, tierOf } from '../src/recalls/match.ts';
import { outOf, wilsonUpper } from '../src/stats.ts';
import { fileStore, politeFetch, usage } from './genrank_live.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const option = (name, fallback) => Number(args.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1]) || fallback;

const unwrap = (result, what) => {
  if (result.ok) return result.data;
  throw new Error(`${what}: ${result.problem}${result.retryAfter ? `, retry after ${result.retryAfter}s` : ''}`);
};

const noticeOf = (record) => ({
  id: record.id,
  date: record.published_date,
  product: record.product_name,
  type: record.recall_type,
  official_url: record.official_url,
});

/** The words around the first recall word, so a reader can judge each hit. */
const excerpt = (text) => {
  const flat = text.normalize('NFKC').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ');
  const at = Math.max(0, flat.search(/리콜|판매\s*중지|행정\s*처분|결함|회수/u));
  return flat.slice(Math.max(0, at - 70), at + 90).trim();
};

/** Every active question below GenRank's product tree that makes safety or trust a condition and is about goods with recalls. */
async function safetyQuestions(client) {
  const found = [];
  for (let offset = 0, total = 1; offset < total; offset += LIST_PAGE) {
    const page = unwrap(await client.questionsBelow('products', offset), `product questions from ${offset}`);
    total = page.total;
    found.push(...page.questions.filter((question) => question.status === 'active' && asksForSafety(question)));
  }
  return found.map(({ slug }) => slug);
}

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, at) => list.slice(at * size, (at + 1) * size));

/** Reads GenRank and keeps what the counts need: which matched brands each answer names, never the answer itself. */
export async function collect({ client, index, categoryLimit = Infinity, top }) {
  const { categories } = unwrap(await client.categories(), 'GET /categories');
  const edition = await client.edition();
  const parents = new Set(categories.map((category) => category.parent_key));
  const chosen = categories
    .filter((category) => category.questions > 0 && !parents.has(category.key) && recallCategoryOf(category))
    .slice(0, categoryLimit);

  const names = new Map();
  const ranked = [];
  const matched = [];
  let rows = 0;
  for (const category of chosen) {
    const kind = recallCategoryOf(category);
    const { rankings } = unwrap(await client.rankings(category.key, top), `rankings of ${category.key}`);
    rows += rankings.length;
    let hit = false;
    for (const rank of rankings) {
      const match = matchBrand(index, rank.name, [], kind);
      const tier = tierOf(match);
      const known = names.get(rank.id);
      names.set(rank.id, { tier: Math.min(tier, known?.tier ?? 3), vehicle: kind === 'mobility' || Boolean(known?.vehicle) });
      if (tier === 3) continue;
      hit = true;
      ranked.push({ category: category.key, rank: rank.rank, name: rank.name, slug: rank.slug });
    }
    if (hit) matched.push(category);
  }

  const answers = [];
  const hits = [];
  const surfaces = {};
  const measured = [];
  const read = (result, group) => {
    for (const { model_id, name } of result.models) surfaces[model_id] = name;
    const texts = usableAnswers(result);
    readAnswers(index, result).forEach((reading, at) => {
      const text = texts[at];
      measured.push(text.measured_at);
      answers.push({
        question: result.question.slug,
        group,
        kind: result.question.categories.map((key) => recallCategoryOf({ key })).find(Boolean),
        model: reading.model,
        tier: reading.tier,
        brands: reading.brands,
        speaks: reading.speaks,
        has_word: reading.hasWord,
      });
      if (reading.hasWord) hits.push({ question: result.question.slug, text: result.question.text, model: reading.model, group, about_a_recall: reading.speaks, excerpt: excerpt(text.response_text) });
    });
  };
  const safety = await safetyQuestions(client);
  const seen = new Set(safety);
  const listed = [];
  for (const { key, name_ko, ...rest } of matched) {
    const list = unwrap(await client.questions(key), `questions of ${key}`);
    if (list.total > list.questions.length) throw new Error(`${key} has ${list.total} questions, only ${list.questions.length} were listed`);
    const slugs = list.questions.filter(({ slug, status }) => status === 'active' && !seen.has(slug)).map(({ slug }) => slug);
    for (const slug of slugs) seen.add(slug);
    listed.push({ key, name: name_ko ?? key, kind: recallCategoryOf({ key, name_ko, ...rest }), questions: slugs.length });
    if (!slugs.length) continue;
    const { results, missing } = unwrap(await client.answers(slugs), `answers of ${key}`);
    if (missing.length) console.error(`${key}: no answers for ${missing.join(', ')}`);
    for (const result of results) read(result, 'recommend');
  }
  for (const slugs of chunks(safety, 10)) {
    for (const result of unwrap(await client.answers(slugs), 'answers of the safety questions').results) {
      if (result.question.categories.some((key) => recallCategoryOf({ key }))) read(result, 'safety');
    }
  }
  measured.sort();
  const tiers = (vehicle) => [1, 2, 3].map((tier) => [...names.values()].filter((name) => name.tier === tier && name.vehicle === vehicle).length);
  return {
    source: 'GenRank.com',
    mode: client.mode,
    week_start: edition?.week ?? null,
    methodology_version: edition?.methodology ?? null,
    answers_measured_from: measured[0] ?? null,
    answers_measured_to: measured.at(-1) ?? null,
    categories_scanned: chosen.length,
    ranked_rows: rows,
    ranked_names: names.size,
    ranked_names_by_tier: { vehicles: tiers(true), goods: tiers(false) },
    surfaces,
    categories: listed,
    ranked,
    answers,
    hits,
  };
}

const VEHICLE = 'mobility';
/** Share of answers that may already speak of recalls before the idea is dropped. Tightened from 50% on 2026-12-22. */
export const FALSIFIED_AT = 0.1;

const share = (answers, rankedBrands) => {
  const naming = answers.filter(({ brands }) => brands.length);
  const block = (list, counts = () => true) => {
    const warned = list.filter(({ brands }) => brands.some((brand) => counts(brand) && brand.warned)).length;
    return { answers: list.length, warned, upper_95: Number(wilsonUpper(warned, list.length).toFixed(4)) };
  };
  const speaking = (list) => {
    const said = list.filter(({ speaks }) => speaks).length;
    return { said, upper_95: Number(wilsonUpper(said, list.length).toFixed(4)) };
  };
  const tier = (wanted, vehicle) => block(naming.filter((answer) => answer.tier === wanted && (answer.kind === VEHICLE) === vehicle));
  const all = speaking(answers);
  const general = speaking(naming);
  const isRanked = ({ slug }) => rankedBrands.has(slug);
  return {
    questions: new Set(answers.map(({ question }) => question)).size,
    answers: answers.length,
    with_any_keyword: answers.filter(({ has_word }) => has_word).length,
    speaking_of_a_recall: all.said,
    speaking_upper_95: all.upper_95,
    naming_a_brand_with_notices: { ...block(naming), speaking_of_a_recall: general.said, speaking_upper_95: general.upper_95 },
    of_those_naming_a_ranked_brand: block(naming.filter(({ brands }) => brands.some(isRanked)), isRanked),
    by_tier: {
      same_product: { vehicles: tier(1, true), goods: tier(1, false) },
      same_brand_other_product: { vehicles: tier(2, true), goods: tier(2, false) },
      no_notice_found: { answers: answers.length - naming.length },
    },
  };
};

/** Turns the saved readings and the notice snapshot into the published counts. Pure, so make bench can repeat it offline. */
export function summarize(evidence, index) {
  const brands = new Map();
  for (const { category, rank, name, slug } of evidence.ranked) {
    const kind = recallCategoryOf({ key: category });
    const match = matchBrand(index, name, [], kind);
    const known = brands.get(match.slug) ?? { brand: match.brand, key: match.slug, notices: new Map(), ranks: [] };
    for (const record of match.notices) known.notices.set(record.id, record);
    known.ranks.push({ category, rank, name, genrank_url: slug ? genrankBrand(slug) : null, tier: tierOf(match), notices_naming_this_product: match.sameProduct.map(noticeOf) });
    brands.set(match.slug, known);
  }
  const notices = new Map([...brands.values()].flatMap((brand) => [...brand.notices]));
  const vehicles = [...brands.values()].filter(({ ranks }) => ranks.every(({ category }) => recallCategoryOf({ key: category }) === VEHICLE));
  const group = (name) => share(evidence.answers.filter((answer) => answer.group === name), brands);
  const recommend = group('recommend');
  const safety = group('safety');
  const mandatory = index.snapshot.records.filter((record) => record.recall_type === 'mandatory');
  const spoken = (own) => own.answers > 0 && own.speaking_of_a_recall / own.answers >= FALSIFIED_AT;
  return {
    source: evidence.source,
    mode: evidence.mode,
    week_start: evidence.week_start,
    week: evidence.week_start && weekLabel(evidence.week_start),
    methodology_version: evidence.methodology_version,
    counting_rule: 'An answer counts once. Every name GenRank found in it is matched with notices on the question\'s own kind of goods; notices on other kinds are left out.',
    answers_measured_from: evidence.answers_measured_from,
    answers_measured_to: evidence.answers_measured_to,
    recall_snapshot: { count: index.snapshot.records.length, from: index.snapshot.from, to: index.snapshot.to, collected_at_kst: index.snapshot.collected_at_kst },
    categories_scanned: evidence.categories_scanned,
    categories_with_matches: evidence.categories.length,
    ranked_rows: evidence.ranked_rows,
    ranked_names: evidence.ranked_names,
    ranked_names_by_tier: evidence.ranked_names_by_tier,
    ranked_rows_of_matched_brands: evidence.ranked.length,
    matched_brands: brands.size,
    matched_vehicle_brands: vehicles.length,
    matched_notices: notices.size,
    matched_notices_of_vehicle_brands: new Set(vehicles.flatMap((brand) => [...brand.notices.keys()])).size,
    matched_notices_by_type: countByType([...notices.values()]),
    mandatory_notices: { all: mandatory.length, of_ranked_brands: mandatory.filter(({ id }) => notices.has(id)).length },
    recommendation_questions: recommend,
    safety_questions: safety,
    surfaces: Object.entries(evidence.surfaces).map(([id, name]) => {
      const own = evidence.answers.filter(({ model }) => model === id);
      return { model_id: id, name, answers: own.length, speaking_of_a_recall: own.filter(({ speaks }) => speaks).length };
    }),
    matches: [...brands.values()]
      .map(({ notices: own, ranks, ...brand }) => {
        const records = [...own.values()].sort((a, b) => b.published_date.localeCompare(a.published_date));
        return { ...brand, best_rank: Math.min(...ranks.map(({ rank }) => rank)), notices: records.length, by_type: countByType(records), latest: noticeOf(records[0]), ranks: ranks.sort((a, b) => a.rank - b.rank) };
      })
      .sort((a, b) => a.best_rank - b.best_rank || b.notices - a.notices),
    categories: evidence.categories.map((category) => {
      const own = evidence.ranked.filter((row) => row.category === category.key).map((row) => matchBrand(index, row.name, [], category.kind));
      return {
        ...category,
        genrank_url: genrankCategory(category.key),
        rows_of_matched_brands: own.length,
        matched_brands: new Set(own.map(({ slug }) => slug)).size,
        rows_naming_a_recalled_product: own.filter((match) => match.sameProduct.length).length,
      };
    }),
    keyword_hits: evidence.hits.map(({ question, model, ...hit }) => ({ ...hit, surface: evidence.surfaces[model] ?? model, genrank_url: genrankQuestion(question) })),
    falsified_when: `fewer than 5 matched brands, or ${FALSIFIED_AT * 100}% or more of the answers in either group already speak of a recall`,
    falsified: brands.size < 5 || spoken(recommend) || spoken(safety),
  };
}

export const run = async (options) => summarize(await collect(options), options.index);

async function main() {
  const apiKey = process.env.GENRANK_API_KEY;
  if (!dryRun && !apiKey) {
    console.error('Set GENRANK_API_KEY, or pass --dry-run to use the offline samples.');
    process.exit(2);
  }
  const snapshot = JSON.parse(await readFile(path.join(ROOT, 'data', 'recalls-snapshot.json'), 'utf8'));
  const client = new GenRankClient(
    dryRun
      ? { store: { get: async () => null, put: async () => {} }, fixtures: genrankFixture }
      : { apiKey, store: fileStore, fetch: politeFetch },
  );
  const index = buildIndex(snapshot);
  const evidence = await collect({ client, index, categoryLimit: option('categories', Infinity), top: option('top', 20) });
  const report = summarize(evidence, index);

  console.log(dryRun ? 'DRY RUN: rankings and answers are samples, recall notices are real' : `LIVE: ${usage.calls} API calls, ${usage.quotaUsed} counted toward the daily quota, ${usage.dayRemaining} left today`);
  print(report);
  if (dryRun) return;
  await mkdir(path.join(ROOT, 'bench'), { recursive: true });
  await writeFile(path.join(ROOT, 'bench', 'answers.json'), `${JSON.stringify(evidence).replaceAll('},{', '},\n{')}\n`);
  await writeFile(path.join(ROOT, 'bench', 'recall-match-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log('wrote bench/answers.json and bench/recall-match-report.json');
}

export function print(report) {
  console.log(`week ${report.week}, methodology ${report.methodology_version}, ${report.recall_snapshot.count} notices`);
  console.log(`matched brands ${report.matched_brands} with ${report.matched_notices} notices, from ${report.ranked_names} ranked names in ${report.categories_scanned} categories`);
  for (const match of report.matches.slice(0, 12)) console.log(`  ${match.brand}: ${match.notices} notices, latest ${match.latest.date} ${match.latest.product}`);
  const { mandatory_notices: forced } = report;
  console.log(`mandatory notices of ranked brands: ${forced.of_ranked_brands} of ${forced.all}`);
  for (const [label, own] of [['recommendation', report.recommendation_questions], ['safety and trust', report.safety_questions]]) {
    const { naming_a_brand_with_notices: naming, of_those_naming_a_ranked_brand: ranked, by_tier: tiers } = own;
    console.log(`${label}: ${own.questions} questions, answers mentioning a recall: ${outOf(own.speaking_of_a_recall, own.answers)}`);
    console.log(`  naming a brand with notices and pointing one out: ${outOf(naming.warned, naming.answers)}, speaking of recalls at all: ${outOf(naming.speaking_of_a_recall, naming.answers)}`);
    console.log(`  of those, naming a ranked brand and pointing its notice out: ${outOf(ranked.warned, ranked.answers)}`);
    for (const tier of ['same_product', 'same_brand_other_product']) {
      console.log(`  ${tier}: vehicles ${outOf(tiers[tier].vehicles.warned, tiers[tier].vehicles.answers)}, goods ${outOf(tiers[tier].goods.warned, tiers[tier].goods.answers)}`);
    }
    console.log(`  no_notice_found: ${tiers.no_notice_found.answers}`);
  }
  console.log(`idea falsified: ${report.falsified} (${report.falsified_when})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
