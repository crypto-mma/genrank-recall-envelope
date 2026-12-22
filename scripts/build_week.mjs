#!/usr/bin/env node
// Records this week's counts and top ranks in data/snapshots/<week>.json, from the published report and snapshots.
// A week already on record is left alone; --replace is for a week that has not been published yet.

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { weekId } from '../src/genrank/links.ts';
import { buildIndex, matchBrand, recallCategoryOf, recallWordsIn } from '../src/recalls/match.ts';
import { FRONT_KEYS } from '../src/categories.ts';
import { answerLines } from '../src/views/answer.ts';
import { labelsOf } from '../src/views/parts.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async (...file) => JSON.parse(await readFile(path.join(ROOT, ...file), 'utf8'));
const [report, audit, genrank, recalls] = await Promise.all([
  read('bench', 'recall-match-report.json'), read('bench', 'validation-audit.json'), read('data', 'genrank-snapshot.json'), read('data', 'recalls-snapshot.json'),
]);
for (const [name, week] of [['audit', audit.week_start], ['GenRank snapshot', genrank.week_start]]) {
  if (week !== report.week_start) throw new Error(`the ${name} is from ${week}, the report from ${report.week_start}`);
}
const index = buildIndex(recalls);
const id = weekId(report.week_start);
const file = path.join(ROOT, 'data', 'snapshots', `${id}.json`);
if (!process.argv.includes('--replace') && (await stat(file).catch(() => null))) {
  console.log(`${id} is already on record`);
  process.exit(0);
}

/** The sentence that speaks of the recall, without markdown, link targets or the cut-off ends of the excerpt. */
const sentenceIn = (excerpt) =>
  answerLines(excerpt.replace(/\(\[[^\]]*\]\([^)]*\)?\)?/g, ''))
    .join(' ')
    .replaceAll('**', '')
    .split(/(?<=[.!?])\s+/)
    .find((sentence) => recallWordsIn(sentence).length)
    .replace(/^[-·]\s*/, '');
const share = ({ answers, warned, upper_95 }) => ({ answers, warned, upper_95 });
const group = ({ questions, answers, speaking_of_a_recall, naming_a_brand_with_notices: naming, by_tier }) => ({
  questions, answers, speaking_of_a_recall,
  naming_a_brand_with_notices: { ...share(naming), speaking_of_a_recall: naming.speaking_of_a_recall },
  by_tier,
});
const from = new Date(Date.parse(recalls.to) - 6 * 86_400_000).toISOString().slice(0, 10);
const fresh = index.snapshot.records.filter(({ published_date }) => published_date >= from);
const ranked = new Set(report.matches.map(({ key }) => key));
const rankings = (key) => genrank.bodies[`/categories/${key}/rankings?language=ko&limit=20`];
const { answers, brand_names: names } = audit;

const record = {
  schema_version: 1,
  week: id,
  week_start: report.week_start,
  previous_week: rankings(FRONT_KEYS[0]).previous_week,
  recorded_at: new Date().toISOString(),
  methodology_version: report.methodology_version,
  source: 'Source: GenRank.com',
  recalls: { count: recalls.records.length, from: recalls.from, to: recalls.to },
  matched_brands: report.matched_brands,
  matched_notices: report.matched_notices,
  mandatory_notices: report.mandatory_notices,
  recommendation_questions: group(report.recommendation_questions),
  safety_questions: group(report.safety_questions),
  baseline_answers: report.keyword_hits.filter(({ about_a_recall }) => about_a_recall).map(({ genrank_url, text, surface, group: from, excerpt }) => ({
    question: decodeURIComponent(genrank_url.split('/').at(-1)), text, surface, group: from, excerpt: sentenceIn(excerpt),
  })),
  audit: {
    flagged_by_first_rule: answers.first_rule.flagged, right_by_first_rule: answers.first_rule.right,
    flagged_now: answers.current_rule.flagged, right_now: answers.current_rule.right,
    sampled_notices: names.sampled, missed_notices: names.missed, notices_on_ranked_brands: names.missed + names.linked_right,
  },
  new_notices: {
    from, to: recalls.to, count: fresh.length,
    of_ranked_brands: fresh.filter(({ brand_keys }) => brand_keys.some((key) => ranked.has(key))).map((notice) => ({ id: notice.id, product: notice.product_name, date: notice.published_date })),
  },
  categories: FRONT_KEYS.map((key) => {
    const { category, rankings: rows } = rankings(key);
    const kind = recallCategoryOf(category);
    return {
      key, name: category.name_ko,
      rows: rows.slice(0, 10).map(({ rank, previous_rank, name, slug }) => ({ rank, previous_rank, name, slug, labels: labelsOf(matchBrand(index, name, [], kind)) })),
    };
  }),
};
await mkdir(path.dirname(file), { recursive: true });
await writeFile(file, `${JSON.stringify(record, null, 1).replace(/[\u2013\u2014]/g, '-')}\n`);
console.log(`recorded ${id}: ${record.new_notices.count} notices since ${from}, ${record.baseline_answers.length} baseline answers`);
