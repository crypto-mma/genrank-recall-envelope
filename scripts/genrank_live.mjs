// Live GenRank reads for scripts: answers are kept on disk, calls are paced under the account limit.
// The key comes from the environment only and is never printed or written.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'genrank');
/** 18 requests a minute; the account allows 30. */
const GAP_MS = 3400;

/** Keeps answers on disk, so a second run in the same week costs no calls. */
export const fileStore = {
  file: (key) => path.join(CACHE, `${createHash('sha256').update(key).digest('hex')}.json`),
  async get(key) {
    return readFile(this.file(key), 'utf8').catch(() => null);
  },
  async put(key, value) {
    await mkdir(CACHE, { recursive: true });
    await writeFile(this.file(key), value);
  },
};

export const usage = { calls: 0, quotaUsed: 0, dayRemaining: null };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let nextAt = 0;

/** The minute limit counts requests; the daily quota counts every question in a bulk read. */
const costOf = (url) => new URL(url).searchParams.get('slugs')?.split(',').length ?? 1;

export async function politeFetch(url, init) {
  const startAt = Math.max(Date.now(), nextAt);
  nextAt = startAt + GAP_MS;
  await wait(startAt - Date.now());
  // The client's own timer started before this wait, so the request gets a fresh one.
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  usage.calls++;
  usage.quotaUsed += costOf(String(url));
  usage.dayRemaining = response.headers.get('x-quota-remaining') ?? usage.dayRemaining;
  if (response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000 - Date.now();
    const pause = Math.min(Math.max(Number(response.headers.get('retry-after')) * 1000 || reset || 0, 0) + 500, 61_000);
    console.error(`minute limit reached, waiting ${Math.ceil(pause / 1000)}s`);
    nextAt = Math.max(nextAt, Date.now() + pause);
  }
  return response;
}
