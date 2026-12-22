#!/usr/bin/env node
// Measures how often brands GenRank ranks also appear on government recall notices,
// and how often the AI answers behind those ranks bring a recall up.
//
//   node scripts/match_recalls.mjs --dry-run              offline: sample rankings, real recall snapshot
//   GENRANK_API_KEY=... node scripts/match_recalls.mjs    live: writes bench/recall-match-report.json
//   Options: --categories=N (default: every consumer category)  --top=20
//
// Scope, fixed before any answer was read: rankings of every leaf product category that recalls can apply to,
// then the answers of three questions in each category where at least one ranked brand has a notice.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCategory, usableAnswers } from '../src/audit.ts';
import { GenRankClient } from '../src/genrank/client.ts';
import { genrankFixture } from '../tests/fixtures/genrank.ts';
import { genrankBrand, genrankCategory, genrankQuestion, weekLabel } from '../src/genrank/links.ts';
import { anyRecallWord, buildIndex, countByType, matchBrand, recallCategoryOf, recallWordsIn } from '../src/recalls/match.ts';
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

export async function run({ client, index, categoryLimit = Infinity, top }) {
  const { categories } = unwrap(await client.categories(), 'GET /categories');
  const edition = await client.edition();
  const parents = new Set(categories.map((category) => category.parent_key));
  const chosen = categories
    .filter((category) => category.questions > 0 && !parents.has(category.key) && recallCategoryOf(category))
    .slice(0, categoryLimit);

  const scanned = [];
  for (const category of chosen) {
    const rankings = unwrap(await client.rankings(category.key, top), `rankings of ${category.key}`);
    const scope = recallCategoryOf(category);
    const matched = rankings.rankings.some((rank) => matchBrand(index, rank.name, [], scope).notices.length);
    scanned.push({ category, rankings, matched });
  }
  const audits = [];
  for (const { rankings } of scanned.filter(({ matched }) => matched)) {
    const audit = await auditCategory(client, index, rankings);
    if (audit.answersResult) unwrap(audit.answersResult, `answers of ${audit.key}`);
    audits.push(audit);
  }

  const matches = new Map();
  for (const audit of audits) {
    for (const row of audit.withNotices) {
      const id = row.match.slug;
      const known = matches.get(id) ?? { brand: index.brands.get(id).label, key: id, notices: new Map(), ranks: [], naming: new Set(), warning: new Set() };
      for (const record of row.match.notices) known.notices.set(record.id, record);
      known.ranks.push({
        category: audit.key,
        category_name: audit.name,
        rank: row.rank.rank,
        name: row.rank.name,
        genrank_url: row.rank.slug ? genrankBrand(row.rank.slug) : null,
        notices_naming_this_product: row.match.sameProduct.map(noticeOf),
      });
      for (const answer of row.naming) known.naming.add(answer);
      for (const answer of row.warning) known.warning.add(answer);
      matches.set(id, known);
    }
  }
  const matchRows = [...matches.values()].map(({ notices, ranks, naming, warning, ...brand }) => {
    const records = [...notices.values()].sort((a, b) => b.published_date.localeCompare(a.published_date));
    return {
      ...brand,
      best_rank: Math.min(...ranks.map(({ rank }) => rank)),
      notices: records.length,
      by_type: countByType(records),
      latest: noticeOf(records[0]),
      ranks: ranks.sort((a, b) => a.rank - b.rank),
      answers_naming_brand: naming.size,
      answers_warning_about_brand: warning.size,
    };
  });

  const questions = [...new Map(audits.flatMap((audit) => audit.questions).map((question) => [question.question.slug, question])).values()];
  const answers = questions.flatMap((question) => usableAnswers(question).map((answer) => ({ question, answer, words: recallWordsIn(answer.response_text) })));
  const speaking = answers.filter(({ words }) => words.length > 0);
  const keyword = answers.filter(({ answer }) => anyRecallWord(answer.response_text));
  const surfaceName = new Map(questions.flatMap(({ models }) => models.map((model) => [model.model_id, model.name])));
  const naming = new Set([...matches.values()].flatMap((brand) => [...brand.naming]));
  const warning = new Set([...matches.values()].flatMap((brand) => [...brand.warning]));
  const productRanks = matchRows.flatMap(({ ranks }) => ranks).filter((rank) => rank.notices_naming_this_product.length);
  return {
    source: 'GenRank.com',
    mode: client.mode,
    week_start: edition?.week ?? null,
    week: edition && weekLabel(edition.week),
    methodology_version: edition?.methodology ?? null,
    answers_measured_from: answers.map(({ answer }) => answer.measured_at).sort()[0] ?? null,
    answers_measured_to: answers.map(({ answer }) => answer.measured_at).sort().at(-1) ?? null,
    recall_snapshot: { count: index.snapshot.records.length, from: index.snapshot.from, to: index.snapshot.to, collected_at_kst: index.snapshot.collected_at_kst },
    categories_scanned: scanned.length,
    categories_with_matches: audits.length,
    ranked_rows: scanned.reduce((sum, { rankings }) => sum + rankings.rankings.length, 0),
    ranked_names: new Set(scanned.flatMap(({ rankings }) => rankings.rankings.map(({ id }) => id))).size,
    matched_brands: matchRows.length,
    matched_notices: new Set([...matches.values()].flatMap(({ notices }) => [...notices.keys()])).size,
    products_named_on_a_notice: new Set(productRanks.map(({ name }) => name)).size,
    questions_read: questions.length,
    answers_read: answers.length,
    answers_containing_any_keyword: keyword.length,
    answers_with_recall_words: speaking.length,
    answers_without_recall_words: answers.length - speaking.length,
    answers_naming_a_matched_brand: naming.size,
    answers_warning_about_a_matched_brand: warning.size,
    surfaces: [...surfaceName].map(([id, name]) => {
      const own = answers.filter(({ answer }) => answer.model_id === id);
      return { model_id: id, name, answers: own.length, with_recall_words: own.filter(({ words }) => words.length).length };
    }),
    matches: matchRows.sort((a, b) => a.best_rank - b.best_rank || b.notices - a.notices),
    categories: audits.map((audit) => ({
      key: audit.key,
      name: audit.name,
      genrank_url: genrankCategory(audit.key),
      ranked: audit.rows.length,
      with_notices: audit.withNotices.length,
      answers: audit.answers,
      answers_with_recall_words: audit.answersWithRecallWords,
      third_party_notices_excluded: new Set(audit.rows.flatMap((row) => row.match.mentions)).size,
    })),
    categories_without_matches: scanned.filter(({ matched }) => !matched).map(({ category }) => category.key),
    keyword_hits: keyword.map(({ question, answer, words }) => ({
      question: question.question.text,
      genrank_url: genrankQuestion(question.question.slug),
      surface: surfaceName.get(answer.model_id) ?? answer.model_id,
      about_a_recall: words.length > 0,
      excerpt: excerpt(answer.response_text),
      warns_about_a_matched_brand: warning.has(answer),
    })),
    // Written down on 2026-12-22, before any live number was seen.
    falsified: matchRows.length < 5 || (answers.length > 0 && speaking.length / answers.length >= 0.5),
  };
}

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
  const report = await run({
    client,
    index: buildIndex(snapshot),
    categoryLimit: option('categories', Infinity),
    top: option('top', 20),
  });

  console.log(dryRun ? 'DRY RUN: rankings and answers are samples, recall notices are real' : `LIVE: ${usage.calls} API calls, ${usage.quotaUsed} counted toward the daily quota, ${usage.dayRemaining} left today`);
  console.log(`week ${report.week}, methodology ${report.methodology_version}, ${report.recall_snapshot.count} notices`);
  console.log(`matched brands ${report.matched_brands}, from ${report.ranked_names} ranked names in ${report.categories_scanned} categories`);
  for (const match of report.matches) {
    console.log(`  ${match.brand}: ${match.notices} notices, latest ${match.latest.date} ${match.latest.product}`);
  }
  console.log(`ranked products named on a notice: ${report.products_named_on_a_notice}`);
  console.log(`answers mentioning a recall: ${report.answers_with_recall_words} of ${report.answers_read}`);
  console.log(`answers warning about a matched brand: ${report.answers_warning_about_a_matched_brand} of ${report.answers_naming_a_matched_brand} naming one`);
  console.log(`idea falsified: ${report.falsified}`);
  if (dryRun) return;
  await mkdir(path.join(ROOT, 'bench'), { recursive: true });
  await writeFile(path.join(ROOT, 'bench', 'recall-match-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log('wrote bench/recall-match-report.json');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
