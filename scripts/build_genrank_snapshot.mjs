#!/usr/bin/env node
// Saves this week's GenRank answers for the front-page categories into data/genrank-snapshot.json,
// so the app shows real figures without a key and when the API is down.
//
//   GENRANK_API_KEY=... node scripts/build_genrank_snapshot.mjs
//
// Only what the front pages show is kept: GenRank asks for a licence to republish a substantial part of its index.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUESTIONS_PER_CATEGORY } from '../src/audit.ts';
import { API_BASE, GenRankClient } from '../src/genrank/client.ts';
import { NEIGHBOURS } from '../src/app.ts';
import { entitySlug, isBrandItself } from '../src/recalls/brands.ts';
import { buildIndex, matchBrand, recallCategoryOf } from '../src/recalls/match.ts';
import { FRONT_KEYS } from '../src/views/home.ts';
import { fileStore, politeFetch, usage } from './genrank_live.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiKey = process.env.GENRANK_API_KEY;
if (!apiKey) {
  console.error('Set GENRANK_API_KEY.');
  process.exit(2);
}
const client = new GenRankClient({ apiKey, store: fileStore, fetch: politeFetch });
const index = buildIndex(JSON.parse(await readFile(path.join(ROOT, 'data', 'recalls-snapshot.json'), 'utf8')));

const need = async (request, what) => {
  const result = await request;
  if (!result.ok || result.staleSince) throw new Error(`${what}: ${result.ok ? 'stale' : result.problem}`);
  return result.data;
};

const ref = ({ id, slug, name }) => ({ id, slug, name });
const meta = ({ week_start, methodology_version, generated_at }) => ({ week_start, methodology_version, generated_at });
const plain = (text) => text.replace(/[\u2013\u2014]/g, '-');
const bodies = {};

const runs = await need(client.runs(), 'runs');
const { week, methodology } = await client.edition();
bodies['/runs?language=ko&weeks=4'] = {
  meta: meta(runs.meta),
  runs: runs.runs.map(({ week_start, scope, status, questions_total, questions_completed, completed_at }) => ({ week_start, scope, status, questions_total, questions_completed, completed_at })),
};

const { categories, meta: categoriesMeta } = await need(client.categories(), 'categories');
const front = FRONT_KEYS.map((key) => {
  const found = categories.find((category) => category.key === key);
  if (!found) throw new Error(`GenRank has no category ${key}`);
  return found;
});
bodies['/categories?language=ko'] = {
  meta: meta(categoriesMeta),
  total: front.length,
  categories: front.map(({ key, name_ko, name_en, level, parent_key, questions, brands, leaders }) => ({
    key, name_ko, name_en, level, parent_key, questions, brands, leaders: leaders.map((leader) => ({ ...ref(leader), score: leader.score })),
  })),
};

async function saveRankings(key) {
  const rankings = await need(client.rankings(key), `rankings of ${key}`);
  bodies[`/categories/${key}/rankings?language=ko&limit=20`] = {
    meta: meta(rankings.meta),
    category: { key: rankings.category.key, name_ko: rankings.category.name_ko },
    week_start: rankings.week_start,
    previous_week: rankings.previous_week,
    total: rankings.total,
    rankings: rankings.rankings.map((row) => ({ ...ref(row), rank: row.rank, score: row.score, previous_rank: row.previous_rank })),
  };
  return rankings;
}

const brands = new Map();
for (const category of front) {
  const base = `/categories/${category.key}`;
  const rankings = await saveRankings(category.key);
  for (const row of rankings.rankings) {
    const match = matchBrand(index, row.name, [], recallCategoryOf(category));
    if (match.notices.length) brands.set(match.slug, match.brand);
  }
  const listed = await need(client.questions(category.key), `questions of ${category.key}`);
  const shown = listed.questions.filter(({ status }) => status === 'active').slice(0, QUESTIONS_PER_CATEGORY);
  bodies[`${base}/questions?language=ko&limit=20`] = {
    meta: meta(listed.meta),
    total: shown.length,
    questions: shown.map(({ slug, text, status, replaced_by }) => ({ slug, text, status, replaced_by })),
  };
  const answers = await need(client.answers(shown.map(({ slug }) => slug)), `answers of ${category.key}`);
  for (const result of answers.results) {
    const { slug, text, status, replaced_by, categories: homes } = result.question;
    bodies[`/questions/${encodeURIComponent(slug)}/results?language=ko`] = {
      meta: meta(answers.meta),
      question: { slug, text, status, replaced_by, categories: homes },
      week_start: result.week_start,
      models: result.models.map(({ model_id, name }) => ({ model_id, name })),
      responses: result.responses.map((answer) => ({
        model_id: answer.model_id,
        measured_at: answer.measured_at,
        week_start: answer.week_start,
        response_text: plain(answer.response_text ?? ''),
        entities: answer.entities.map(ref),
        citations: [],
        status: answer.status,
      })),
      entities: result.entities.map(ref),
    };
  }
}

// Lists of brands without notices, shown beside notices of other kinds.
for (const key of Object.values(NEIGHBOURS)) await saveRankings(key);

const missing = [];
for (const [key, label] of brands) {
  const slug = entitySlug(label);
  const direct = await client.entity(slug);
  let overview = direct.ok && isBrandItself(direct.data.entity.name, key) ? direct.data : null;
  if (!overview) {
    const search = await need(client.searchEntities(label), `search ${label}`);
    const same = search.entities.find(({ name }) => isBrandItself(name, key));
    if (same) overview = await need(client.entity(same.slug ?? same.id), `overview of ${label}`);
  }
  if (!overview) {
    missing.push(key);
    continue;
  }
  bodies[`/entities/${encodeURIComponent(slug)}/overview?language=ko`] = {
    meta: meta(overview.meta),
    entity: { ...ref(overview.entity), aliases: overview.entity.aliases },
    categories: overview.categories.map(({ key: home, name_ko, rank, total, mentions_4w }) => ({ key: home, name_ko, rank, total, mentions_4w })),
    questions: overview.questions.slice(0, 5).map(({ slug: asked, text, status }) => ({ slug: asked, text, status })),
  };
}

const file = path.join(ROOT, 'data', 'genrank-snapshot.json');
await writeFile(file, `${JSON.stringify({
  schema_version: 1,
  source: 'Source: GenRank.com',
  api: API_BASE,
  week_start: week,
  methodology_version: methodology,
  read_at: new Date().toISOString(),
  note: 'Real API responses, cut to the fields this app reads. In answer texts, long dashes are written as hyphens.',
  bodies,
}, null, 1)}\n`);
console.log(`week ${week}, methodology ${methodology}: ${front.length} categories, ${Object.keys(bodies).length} responses, ${brands.size - missing.length} brands`);
if (missing.length) console.log(`ranked only through their products: ${missing.join(', ')}`);
console.log(`${usage.calls} API calls, ${usage.quotaUsed} counted toward the daily quota, ${usage.dayRemaining} left today`);
