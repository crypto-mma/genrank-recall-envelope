import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FALSIFIED_AT, run, summarize } from '../scripts/match_recalls.mjs';
import { GenRankClient } from '../src/genrank/client.ts';
import { wilsonUpper } from '../src/stats.ts';
import { genrankFixture } from './fixtures/genrank.ts';
import { buildIndex } from '../src/recalls/match.ts';

const script = fileURLToPath(new URL('../scripts/match_recalls.mjs', import.meta.url));
const { GENRANK_API_KEY: _, ...env } = process.env;

it('--dry-run matches sample rankings with the real snapshot, offline', () => {
  const output = execFileSync('node', [script, '--dry-run'], { env, encoding: 'utf8' });
  expect(output).toContain('DRY RUN: rankings and answers are samples, recall notices are real');
  expect(output).toMatch(/앤커: \d+ notices/);
  expect(output).toMatch(/recommendation: \d+ questions/);
  expect(output).toMatch(/safety and trust: \d+ questions/);
  expect(Number(output.match(/matched brands (\d+)/)[1])).toBeGreaterThanOrEqual(10);
  expect(Number(output.match(/answers mentioning a recall: (\d+)/)[1])).toBeGreaterThan(0);
});

it('refuses to run live without a key', () => {
  expect(() => execFileSync('node', [script], { env, stdio: 'pipe' })).toThrow(/GENRANK_API_KEY/);
});

it('live mode takes the same path over HTTP as the dry run takes over samples', async () => {
  const index = buildIndex(JSON.parse(readFileSync(new URL('../data/recalls-snapshot.json', import.meta.url), 'utf8')));
  const store = { get: async () => null, put: async () => {} };
  const asked = [];
  const http = async (url) => {
    const path = url.replace('https://www.genrank.com/api/v2', '');
    asked.push(path);
    return Response.json(genrankFixture(path));
  };
  const options = { index, categoryLimit: 8, top: 20 };
  const live = await run({ ...options, client: new GenRankClient({ apiKey: 'test-key-not-real', store, fetch: http }) });
  const dry = await run({ ...options, client: new GenRankClient({ store, fixtures: genrankFixture }) });
  expect({ ...live, mode: '' }).toEqual({ ...dry, mode: '' });
  expect(asked.some((path) => path.startsWith('/runs?language=ko'))).toBe(true);
  expect(asked.some((path) => path.startsWith('/questions/results'))).toBe(true);
});

describe('the published report', () => {
  const read = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
  const report = read('bench/recall-match-report.json');
  const evidence = read('bench/answers.json');

  it('repeats from the saved readings without a key', () => {
    const output = execFileSync('node', [fileURLToPath(new URL('../scripts/bench.mjs', import.meta.url))], { env, encoding: 'utf8' });
    expect(output).toContain('repeats byte for byte');
  });

  it('read every active question it listed, with no cap of three', () => {
    expect(report.categories.some(({ questions }) => questions > 3)).toBe(true);
    expect(report.categories.reduce((sum, { questions }) => sum + questions, 0)).toBe(report.recommendation_questions.questions);
  });

  it.each(['recommendation_questions', 'safety_questions'])('splits all %s answers into three tiers, vehicles apart from goods', (group) => {
    const { answers, by_tier: tiers, naming_a_brand_with_notices: naming } = report[group];
    const sum = (tier) => tiers[tier].vehicles.answers + tiers[tier].goods.answers;
    expect(sum('same_product') + sum('same_brand_other_product')).toBe(naming.answers);
    expect(naming.answers + tiers.no_notice_found.answers).toBe(answers);
    expect(report[group].speaking_upper_95).toBeCloseTo(wilsonUpper(report[group].speaking_of_a_recall, answers), 4);
  });

  it('drops the idea at one answer in ten, in either group', () => {
    expect(FALSIFIED_AT).toBe(0.1);
    expect(report.falsified).toBe(false);
    const index = buildIndex(read('data/recalls-snapshot.json'));
    const loud = (group) => {
      let left = Math.ceil(evidence.answers.filter((answer) => answer.group === group).length * 0.1);
      return { ...evidence, answers: evidence.answers.map((answer) => ({ ...answer, speaks: answer.group === group && left-- > 0 })) };
    };
    expect(summarize(loud('recommend'), index).falsified).toBe(true);
    expect(summarize(loud('safety'), index).falsified).toBe(true);
  });

  it('is what this week\'s record and the audit speak of', () => {
    const week = read('data/snapshots/2026-52.json');
    const audit = read('bench/validation-audit.json');
    expect(week.week_start).toBe(report.week_start);
    expect(week.matched_notices).toBe(report.matched_notices);
    expect(week.mandatory_notices).toEqual(report.mandatory_notices);
    expect(week.recommendation_questions.by_tier).toEqual(report.recommendation_questions.by_tier);
    expect(week.baseline_answers).toHaveLength(report.recommendation_questions.speaking_of_a_recall + report.safety_questions.speaking_of_a_recall);
    expect(audit.week_start).toBe(report.week_start);
    expect(audit.answers.search_for_misses.answers_naming_a_brand_with_notices).toBe(report.recommendation_questions.naming_a_brand_with_notices.answers);
    const flagged = audit.answers.every_answer_with_a_recall_word.filter((hit) => hit.flagged_now);
    expect(audit.answers.current_rule).toMatchObject({ flagged: flagged.length, right: flagged.filter((hit) => hit.is_recall).length });
    const { notices, sampled, missed, linked_right, not_ranked_brand } = audit.brand_names;
    expect(notices).toHaveLength(100);
    expect(missed + linked_right + not_ranked_brand).toBe(sampled);
    expect(notices.filter(({ verdict }) => verdict === 'missed')).toHaveLength(missed);
  });
});
