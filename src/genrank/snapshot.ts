import bundled from '../../data/genrank-snapshot.json' with { type: 'json' };
import type { QuestionResultsResponse } from './types.ts';

export interface GenRankSnapshot {
  schema_version: 1;
  /** Attribution line GenRank asks for. */
  source: string;
  week_start: string;
  methodology_version: string;
  read_at: string;
  /** Real responses keyed by API path, cut down to the fields this app reads. */
  bodies: Record<string, unknown>;
}

export const snapshot = bundled as unknown as GenRankSnapshot;

const WEEK_MS = 7 * 86_400_000;
/** The next Korean edition opens on Sunday 00:00 KST; from then on the saved one is the older one. */
export const outdated = (now: number) => now >= Date.parse(`${snapshot.week_start}T00:00:00+09:00`) + WEEK_MS;

/** Answers an API path from the measurement shipped with the app, or undefined when it was not read. */
export function measured(path: string): unknown {
  const url = new URL(path, 'https://snapshot.invalid');
  if (url.pathname !== '/questions/results') return snapshot.bodies[path];
  const slugs = (url.searchParams.get('slugs') ?? '').split(',');
  const found = slugs.flatMap((slug) => {
    const body = snapshot.bodies[`/questions/${encodeURIComponent(slug)}/results?language=ko`] as QuestionResultsResponse | undefined;
    return body ? [body] : [];
  });
  return found.length ? { meta: found[0]?.meta, results: found, missing: [], unchanged: [] } : undefined;
}
