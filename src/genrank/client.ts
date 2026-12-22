// The only place that holds the GenRank key. It runs on the server and never puts the key in a response, a log or a URL.

import type {
  BulkResultsResponse,
  CategoriesResponse,
  CategoryQuestionsResponse,
  CategoryRankingsResponse,
  EntityOverviewResponse,
  EntitySearchResponse,
  QuestionResultsResponse,
  RunsResponse,
} from './types.ts';

export const API_BASE = 'https://www.genrank.com/api/v2';
const TIMEOUT_MS = 6000;
const RUNS_TTL_MS = 10 * 60 * 1000;
const RUNS_KEY = '/runs?language=ko&weeks=4';

export type Problem =
  | 'no_key'
  | 'unauthorized'
  | 'not_found'
  | 'gone'
  | 'rate_limited'
  | 'slow'
  | 'unavailable';

export type Origin = 'live' | 'cache' | 'snapshot' | 'fixture';

export interface Loaded<T> {
  ok: true;
  data: T;
  origin: Origin;
  /** Set when the numbers shown are older than the current edition or the API flagged them stale. */
  staleSince: string | null;
  /** Set when the entity asked for was merged into another one. */
  movedTo: { id: string; slug: string | null } | null;
}
export interface Failed {
  ok: false;
  problem: Problem;
  retryAfter: number | null;
}
export type Result<T> = Loaded<T> | Failed;

/** The slice of KV this client needs, so tests can hand in a Map. */
export interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

interface Entry {
  week: string | null;
  etag: string | null;
  stale: string | null;
  savedAt: number;
  movedTo: { id: string; slug: string | null } | null;
  body: unknown;
  /** Remembers that the API has no such item, so a missing brand costs one call a week. */
  absent?: 'not_found' | 'gone';
}

export interface ClientOptions {
  apiKey?: string | undefined;
  store: Store;
  /** The measurement shipped with the app: used without a key, and when the API does not answer. */
  snapshot?: { read: (path: string) => unknown; readAt: string; outdated: (now: number) => boolean } | undefined;
  /** Offline answers in the documented response shapes, for tests and local preview. */
  fixtures?: ((path: string) => unknown) | undefined;
  fetch?: typeof fetch;
  now?: () => number;
}

const failed = (problem: Problem, retryAfter: number | null = null): Failed => ({ ok: false, problem, retryAfter });

export class GenRankClient {
  readonly #key: string | undefined;
  readonly #store: Store;
  readonly #fixtures: ClientOptions['fixtures'];
  readonly #snapshot: ClientOptions['snapshot'];
  readonly #fetch: typeof fetch;
  readonly #now: () => number;
  #week: Promise<string | null> | undefined;

  constructor(options: ClientOptions) {
    this.#key = options.apiKey?.trim() || undefined;
    this.#store = options.store;
    this.#fixtures = options.fixtures;
    this.#snapshot = options.snapshot;
    this.#fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.#now = options.now ?? Date.now;
  }

  get mode(): 'live' | 'fixture' | 'snapshot' | 'off' {
    if (this.#key) return 'live';
    if (this.#fixtures) return 'fixture';
    return this.#snapshot ? 'snapshot' : 'off';
  }

  runs(): Promise<Result<RunsResponse>> {
    return this.#read(RUNS_KEY, null);
  }
  categories(): Promise<Result<CategoriesResponse>> {
    return this.#weekly('/categories?language=ko');
  }
  rankings(key: string, limit = 20): Promise<Result<CategoryRankingsResponse>> {
    return this.#weekly(`/categories/${encodeURIComponent(key)}/rankings?language=ko&limit=${limit}`);
  }
  questions(key: string, limit = 20): Promise<Result<CategoryQuestionsResponse>> {
    return this.#weekly(`/categories/${encodeURIComponent(key)}/questions?language=ko&limit=${limit}`);
  }
  /** Counts one call per question toward the daily quota, so callers pass only what one screen shows. */
  answers(slugs: string[]): Promise<Result<BulkResultsResponse>> {
    const list = slugs.map(encodeURIComponent).join(',');
    return this.#weekly(`/questions/results?language=ko&slugs=${list}`);
  }
  question(slug: string): Promise<Result<QuestionResultsResponse>> {
    return this.#weekly(`/questions/${encodeURIComponent(slug)}/results?language=ko`);
  }
  entity(slug: string): Promise<Result<EntityOverviewResponse>> {
    return this.#weekly(`/entities/${encodeURIComponent(slug)}/overview?language=ko`);
  }
  searchEntities(name: string): Promise<Result<EntitySearchResponse>> {
    return this.#weekly(`/entities/search?language=ko&limit=5&q=${encodeURIComponent(name)}`);
  }

  /** Sunday that starts the latest completed Korean edition. Every other read is cached under it. */
  currentWeek(): Promise<string | null> {
    this.#week ??= this.runs().then((result) => {
      if (!result.ok) return null;
      const done = result.data.runs.filter((run) => run.status === 'completed' && run.scope === 'national');
      return done.map((run) => run.week_start).sort().at(-1) ?? null;
    });
    return this.#week;
  }

  /** Week and methodology of the figures on screen. */
  async edition(): Promise<{ week: string; methodology: string | null } | null> {
    const [runs, week] = [await this.runs(), await this.currentWeek()];
    return week && runs.ok ? { week, methodology: runs.data.meta.methodology_version } : null;
  }

  async #weekly<T>(path: string): Promise<Result<T>> {
    if (this.mode !== 'live') return this.#read(path, null);
    return this.#read(path, await this.currentWeek());
  }

  async #read<T>(path: string, week: string | null): Promise<Result<T>> {
    if (this.mode === 'off') return failed('no_key');
    if (this.mode === 'snapshot') return this.#shipped<T>(path) ?? failed('no_key');
    if (this.mode === 'fixture') {
      const body = this.#fixtures?.(path);
      return body === undefined
        ? failed('not_found')
        : { ok: true, data: body as T, origin: 'fixture', staleSince: null, movedTo: null };
    }

    const kept = await this.#kept(path);
    if (kept && this.#fresh(path, kept, week)) {
      return kept.absent ? failed(kept.absent) : this.#loaded<T>(kept, 'cache', kept.stale);
    }

    const answer = await this.#call(path, kept);
    if ('entry' in answer) {
      const entry = { ...answer.entry, week };
      await this.#keep(path, entry);
      return this.#loaded<T>(entry, answer.reused ? 'cache' : 'live', entry.stale);
    }
    // An edition already read is better than an empty page, as long as the screen says how old it is.
    if (answer.problem === 'gone' || answer.problem === 'not_found') {
      const absent = answer.problem;
      await this.#keep(path, { week, etag: null, stale: null, savedAt: this.#now(), movedTo: null, body: null, absent });
      return answer;
    }
    if (kept && !kept.absent) return this.#loaded<T>(kept, 'cache', kept.stale ?? new Date(kept.savedAt).toISOString());
    return this.#shipped<T>(path) ?? answer;
  }

  #shipped<T>(path: string): Loaded<T> | null {
    const body = this.#snapshot?.read(path);
    if (!this.#snapshot || body === undefined) return null;
    const staleSince = this.#snapshot.outdated(this.#now()) ? this.#snapshot.readAt : null;
    return { ok: true, data: body as T, origin: 'snapshot', staleSince, movedTo: null };
  }

  #fresh(path: string, kept: Entry, week: string | null): boolean {
    const age = this.#now() - kept.savedAt;
    // A stale answer is asked for again after a minute, as the API documentation advises.
    if (kept.stale) return age < 60_000;
    if (path === RUNS_KEY) return age < RUNS_TTL_MS;
    return week === null ? age < RUNS_TTL_MS : kept.week === week;
  }

  async #call(path: string, kept: Entry | null): Promise<{ entry: Entry; reused: boolean } | Failed> {
    let url = `${API_BASE}${path}`;
    let movedTo: Entry['movedTo'] = null;
    for (let hop = 0; hop < 3; hop++) {
      const headers: Record<string, string> = { authorization: `Bearer ${this.#key}`, accept: 'application/json' };
      if (kept?.etag && hop === 0) headers['if-none-match'] = kept.etag;
      let response: Response;
      let body: unknown = null;
      try {
        response = await this.#fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (response.status === 304 && kept) return { entry: { ...kept, stale: null, savedAt: this.#now() }, reused: true };
        body = await response.json().catch(() => null);
      } catch (error) {
        return failed(error instanceof Error && error.name === 'TimeoutError' ? 'slow' : 'unavailable');
      }
      if (response.status === 301) {
        const target = (body as { redirected_to?: { id: string; slug: string | null } } | null)?.redirected_to;
        if (!target) return failed('not_found');
        movedTo = target;
        url = url.replace(/\/entities\/[^/?]+/, `/entities/${encodeURIComponent(target.id)}`);
        continue;
      }
      if (response.ok && body !== null) {
        const stale = response.headers.get('x-genrank-stale');
        const etag = response.headers.get('etag');
        return { entry: { week: null, etag: movedTo ? null : etag, stale, savedAt: this.#now(), movedTo, body }, reused: false };
      }
      return failed(problemOf(response.status), Number(response.headers.get('retry-after')) || null);
    }
    return failed('unavailable');
  }

  #loaded<T>(entry: Entry, origin: Origin, staleSince: string | null): Loaded<T> {
    return { ok: true, data: entry.body as T, origin, staleSince, movedTo: entry.movedTo };
  }

  async #kept(path: string): Promise<Entry | null> {
    try {
      const text = await this.#store.get(`genrank:v1:${path}`);
      return text ? (JSON.parse(text) as Entry) : null;
    } catch {
      return null;
    }
  }

  async #keep(path: string, entry: Entry): Promise<void> {
    try {
      await this.#store.put(`genrank:v1:${path}`, JSON.stringify(entry), { expirationTtl: 60 * 60 * 24 * 30 });
    } catch {
      // The page still renders from the answer in hand; only the next visitor pays for another read.
    }
  }
}

function problemOf(status: number): Problem {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 404) return 'not_found';
  if (status === 410) return 'gone';
  if (status === 429) return 'rate_limited';
  return 'unavailable';
}
