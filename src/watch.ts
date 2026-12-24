// What this week changed for the products kept in one box: GenRank's rank beside last week's, and notices published since.

import type { Mention } from './answer-check.ts';
import type { BoxLine } from './box.ts';
import { genrankBrand, weekId } from './genrank/links.ts';
import type { RecallRecord } from './recalls/types.ts';

/** Products followed week by week. One name can cost one GenRank request, and a visit may spend five. */
export const MOST_WATCHED = 5;

export interface Change {
  name: string;
  /** Where GenRank ranks it, or null when it is not in a list this app reads. */
  rank: string | null;
  moved: string | null;
  source: { href: string; name: string } | null;
  /** Notices on the product or its brand published since the week before began. */
  fresh: RecallRecord[];
  notice: string;
  /** True when the rank or the notices differ from the week before. */
  changed: boolean;
}

export interface Watch {
  week: string;
  weekStart: string;
  /** Notices published after this day count as new. */
  since: string;
  /** Day the government notices were collected; nothing later can be in here. */
  until: string;
  changes: Change[];
  left: number;
}

export const movedText = (rank: number, previous: number | null) =>
  previous === null ? '새로 들어옴' : previous === rank ? '지난주와 같음' : `지난주 ${previous}위에서 ${Math.abs(previous - rank)}칸 ${previous > rank ? '오름' : '내림'}`;

export function changeOf({ name, match, place }: Mention, since: string, kept: RecallRecord[] = []): Change {
  const own = new Set([...match.sameProduct, ...kept]);
  const fresh = [...new Set([...own, ...match.notices, ...match.elsewhere])].filter((record) => record.published_date > since);
  const exact = fresh.filter((record) => own.has(record)).length;
  const moved = place && place.previous !== undefined ? movedText(place.rank, place.previous) : null;
  return {
    name,
    rank: place ? `${place.category} ${place.rank}위` : null,
    moved,
    source: place?.slug ? { href: genrankBrand(place.slug), name: place.name } : null,
    fresh,
    notice: !fresh.length ? '새 공표 없음' : exact ? `이 제품 새 공표 ${exact}건` : `같은 브랜드 새 공표 ${fresh.length}건`,
    changed: fresh.length > 0 || (place?.previous !== undefined && place.previous !== place.rank),
  };
}

export const weekBefore = (weekStart: string) => new Date(Date.parse(`${weekStart}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);

export function watchBox(lines: BoxLine[], mentions: Mention[], weekStart: string, until: string): Watch {
  const since = weekBefore(weekStart);
  return {
    week: weekId(weekStart),
    weekStart,
    since,
    until,
    changes: mentions.slice(0, MOST_WATCHED).map((mention, at) => changeOf(mention, since, [lines[at]?.hit, lines[at]?.kept].filter((record) => record != null))),
    left: Math.max(0, mentions.length - MOST_WATCHED),
  };
}

export const changeText = ({ name, rank, moved, source, notice }: Change) => `${name}: ${rank ? `${source && source.name !== name ? `${source.name} ` : ''}${rank}${moved ? `(${moved})` : ''}` : 'GenRank 상위 순위에 없음'}, ${notice}`;

const xml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** One box as a feed. A new GenRank week or a new collection of notices makes a new entry; the same ones do not. */
export function boxFeed(watch: Watch, code: string, origin: string, collectedAt: string): string {
  const url = `${origin}/box?b=${code}`;
  const moved = watch.changes.filter(({ changed }) => changed).length;
  const published = new Date(Math.max(Date.parse(`${watch.weekStart}T00:00:00Z`), Date.parse(collectedAt))).toUTCString();
  const title = `${watch.week}주 내 물건 ${watch.changes.length}개: ${moved ? `${moved}개에 변동` : '변동 없음'}`;
  const body = [...watch.changes.map(changeText), `새 공표는 ${watch.since} 뒤부터 ${watch.until} 수집분까지예요. 안전 보증은 아니에요. 출처: GenRank.com, 정부 리콜 공표`].join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>리콜 봉투: 내 물건 주간 변동</title>
<link>${url}</link>
<atom:link href="${origin}/feed.xml?b=${code}" rel="self" type="application/rss+xml"/>
<description>보관함 제품의 GenRank 순위 변화와 새 정부 공표를 매주 알려 줘요</description>
<language>ko</language>
<ttl>720</ttl>
<item><title>${xml(title)}</title><link>${url}</link><guid isPermaLink="false">${watch.weekStart}/${watch.until}/${code}</guid><pubDate>${published}</pubDate><description>${xml(body)}</description></item>
</channel></rss>
`;
}
