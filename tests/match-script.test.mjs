import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { run } from '../scripts/match_recalls.mjs';
import { GenRankClient } from '../src/genrank/client.ts';
import { genrankFixture } from '../src/genrank/fixtures.ts';
import { buildIndex } from '../src/recalls/match.ts';

const script = fileURLToPath(new URL('../scripts/match_recalls.mjs', import.meta.url));
const { GENRANK_API_KEY: _, ...env } = process.env;

it('--dry-run matches sample rankings with the real snapshot, offline', () => {
  const output = execFileSync('node', [script, '--dry-run'], { env, encoding: 'utf8' });
  expect(output).toContain('DRY RUN: rankings and answers are samples, recall notices are real');
  expect(output).toMatch(/앤커: \d+ notices/);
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
