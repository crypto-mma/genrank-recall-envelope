#!/usr/bin/env node
// Measures how often brands GenRank ranks also appear on government recall notices,
// and how often the AI answers behind those ranks bring a recall up.
//
//   node scripts/match_recalls.mjs --dry-run              offline: sample rankings, real recall snapshot
//   GENRANK_API_KEY=... node scripts/match_recalls.mjs    live: writes bench/recall-match-report.json
//   Options: --categories=8  --top=20

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCategory, usableAnswers } from '../src/audit.ts';
import { GenRankClient } from '../src/genrank/client.ts';
import { genrankFixture } from '../src/genrank/fixtures.ts';
import { genrankBrand, genrankCategory, genrankQuestion, weekLabel } from '../src/genrank/links.ts';
import { buildIndex, countByType, recallCategoryOf, recallWordsIn } from '../src/recalls/match.ts';
import { FRONT_KEYS } from '../src/views/home.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'genrank');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const option = (name, fallback) => Number(args.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1]) || fallback;

/** Keeps answers on disk, so a second run in the same week costs no calls. */
const fileStore = {
  file: (key) => path.join(CACHE, `${Buffer.from(key).toString('base64url').slice(0, 200)}.json`),
  async get(key) {
    return readFile(this.file(key), 'utf8').catch(() => null);
  },
  async put(key, value) {
    await mkdir(CACHE, { recursive: true });
    await writeFile(this.file(key), value);
  },
};

/** Waits out the minute window the API reports instead of running into 429. */
let calls = 0;
async function politeFetch(url, init) {
  const response = await fetch(url, init);
  calls++;
  if (response.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
    const wait = Math.min(Math.max(reset - Date.now(), 0) + 500, 61_000);
    console.error(`minute limit reached, waiting ${Math.ceil(wait / 1000)}s`);
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  return response;
}

const unwrap = (result, what) => {
  if (result.ok) return result.data;
  throw new Error(`${what}: ${result.problem}${result.retryAfter ? `, retry after ${result.retryAfter}s` : ''}`);
};

export async function run({ client, index, categoryLimit, top }) {
  const { categories } = unwrap(await client.categories(), 'GET /categories');
  const week = await client.currentWeek();
  const byKey = new Map(categories.map((category) => [category.key, category]));
  const front = FRONT_KEYS.flatMap((key) => byKey.get(key) ?? []);
  const rest = categories
    .filter((category) => !front.includes(category) && category.questions > 0 && recallCategoryOf(category))
    .sort((a, b) => b.brands - a.brands);
  const chosen = [...front, ...rest].slice(0, categoryLimit);

  const audits = [];
  for (const { key } of chosen) {
    const rankings = await client.rankings(key, top);
    if (!rankings.ok) {
      console.error(`skipped ${key}: ${rankings.problem}`);
      continue;
    }
    audits.push(await auditCategory(client, index, rankings.data));
  }

  const matches = new Map();
  for (const audit of audits) {
    for (const row of audit.withNotices) {
      const id = row.match.slug;
      const known = matches.get(id) ?? {
        brand: row.rank.name,
        key: id,
        genrank_url: row.rank.slug ? genrankBrand(row.rank.slug) : null,
        notices: row.match.notices.length,
        by_type: countByType(row.match.notices),
        latest: {
          date: row.match.notices[0].published_date,
          product: row.match.notices[0].product_name,
          official_url: row.match.notices[0].official_url,
        },
        ranks: [],
        answers_naming_brand: 0,
        answers_warning_about_brand: 0,
      };
      known.ranks.push({ category: audit.key, rank: row.rank.rank });
      known.answers_naming_brand += row.named;
      known.answers_warning_about_brand += row.warned;
      matches.set(id, known);
    }
  }

  const questions = new Map(audits.flatMap((audit) => audit.questions).map((question) => [question.question.slug, question]));
  const answers = [...questions.values()].flatMap(usableAnswers);
  const withWords = answers.filter((answer) => recallWordsIn(answer.response_text).length > 0);
  const rankedBrands = new Set(audits.flatMap((audit) => audit.rows.map((row) => row.rank.id)));
  return {
    mode: client.mode,
    week: week && weekLabel(week),
    recall_snapshot: { count: index.snapshot.records.length, collected_at_kst: index.snapshot.collected_at_kst },
    categories: audits.map((audit) => ({
      key: audit.key,
      name: audit.name,
      genrank_url: genrankCategory(audit.key),
      ranked: audit.rows.length,
      with_notices: audit.withNotices.length,
      answers: audit.answers,
      answers_with_recall_words: audit.answersWithRecallWords,
      third_party_notices_excluded: audit.rows.reduce((sum, row) => sum + row.match.mentions.length, 0),
    })),
    ranked_brands: rankedBrands.size,
    matched_brands: matches.size,
    matches: [...matches.values()].sort((a, b) => b.notices - a.notices),
    answers_read: answers.length,
    answers_with_recall_words: withWords.length,
    questions: [...questions.values()].map((question) => ({
      text: question.question.text,
      genrank_url: genrankQuestion(question.question.slug),
      answers: usableAnswers(question).length,
      words: [...new Set(usableAnswers(question).flatMap((answer) => recallWordsIn(answer.response_text)))],
    })),
    // Written down on 2026-12-22, before any live number was seen.
    falsified: matches.size < 5 || (answers.length > 0 && withWords.length / answers.length >= 0.5),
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
    categoryLimit: option('categories', 8),
    top: option('top', 20),
  });

  console.log(dryRun ? 'DRY RUN: rankings and answers are samples, recall notices are real' : `LIVE: ${calls} API calls`);
  console.log(`week ${report.week}, ${report.recall_snapshot.count} notices`);
  console.log(`matched brands ${report.matched_brands} of ${report.ranked_brands} ranked`);
  for (const match of report.matches) {
    console.log(`  ${match.brand}: ${match.notices} notices, latest ${match.latest.date} ${match.latest.product}`);
  }
  console.log(`answers mentioning a recall: ${report.answers_with_recall_words} of ${report.answers_read}`);
  console.log(`idea falsified: ${report.falsified}`);
  if (dryRun) return;
  await mkdir(path.join(ROOT, 'bench'), { recursive: true });
  await writeFile(path.join(ROOT, 'bench', 'recall-match-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log('wrote bench/recall-match-report.json');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
