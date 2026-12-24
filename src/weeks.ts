// Weekly records of what was measured, kept as written. scripts/build_week.mjs adds one file a week and never changes an old one.

import week202652 from '../data/snapshots/2026-52.json' with { type: 'json' };
import type { Tone } from './views/parts.ts';

interface Share {
  answers: number;
  warned: number;
  upper_95: number;
}
export interface GroupFindings {
  questions: number;
  answers: number;
  speaking_of_a_recall: number;
  naming_a_brand_with_notices: Share & { speaking_of_a_recall: number };
  by_tier: Record<'same_product' | 'same_brand_other_product', { vehicles: Share; goods: Share }> & { no_notice_found: { answers: number } };
}
export interface WeekRow {
  rank: number;
  previous_rank: number | null;
  name: string;
  slug: string | null;
  labels: { tone: Tone; text: string }[];
}
export interface WeekRecord {
  schema_version: 1;
  week: string;
  week_start: string;
  previous_week: string | null;
  recorded_at: string;
  methodology_version: string;
  source: string;
  recalls: { count: number; from: string; to: string };
  matched_brands: number;
  matched_notices: number;
  mandatory_notices: { all: number; of_ranked_brands: number };
  recommendation_questions: GroupFindings;
  safety_questions: GroupFindings;
  baseline_answers: { question: string; text: string; surface: string; group: string; excerpt: string }[];
  audit: { flagged_by_first_rule: number; right_by_first_rule: number; flagged_now: number; right_now: number; sampled_notices: number; missed_notices: number; notices_on_ranked_brands: number };
  new_notices: { from: string; to: string; count: number; of_ranked_brands: { id: string; product: string; date: string }[] };
  categories: { key: string; name: string; rows: WeekRow[] }[];
}

/** Oldest first. A test checks that every file in data/snapshots is listed here. */
export const WEEKS = [week202652] as unknown as [WeekRecord, ...WeekRecord[]];
export const latestWeek = WEEKS.at(-1) as WeekRecord;
export const findWeek = (id: string) => WEEKS.find(({ week }) => week === id) ?? null;
export const weekBefore = (record: WeekRecord, weeks: WeekRecord[] = WEEKS) => weeks[weeks.indexOf(record) - 1] ?? null;

const xml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** One line a reader of the feed can use without opening it. */
export const weekSummary = ({ matched_brands, matched_notices, recommendation_questions: group, new_notices, mandatory_notices }: WeekRecord) =>
  `AI 추천 상위 브랜드 ${matched_brands}곳에 정부 공표 ${matched_notices}건. 추천 답변 ${group.answers.toLocaleString('ko-KR')}건 중 리콜을 말한 답변 ${group.speaking_of_a_recall}건. 새로 올라온 공표 ${new_notices.count}건. 강제 회수 ${mandatory_notices.all.toLocaleString('ko-KR')}건 중 상위 브랜드 것 ${mandatory_notices.of_ranked_brands}건.`;

export function weekFeed(origin: string, weeks: WeekRecord[] = WEEKS, self = '/week/rss.xml'): string {
  const items = [...weeks].reverse().map((record) => {
    const url = `${origin}/week/${record.week}`;
    return `<item><title>${xml(`${record.week}주 AI 추천과 정부 공표 대조`)}</title><link>${url}</link><guid isPermaLink="true">${url}</guid><pubDate>${new Date(record.recorded_at).toUTCString()}</pubDate><description>${xml(`${weekSummary(record)} 출처: GenRank.com`)}</description></item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>리콜 봉투 주간 기록</title>
<link>${origin}/week/${(weeks.at(-1) as WeekRecord).week}</link>
<atom:link href="${origin}${self}" rel="self" type="application/rss+xml"/>
<description>AI 추천 브랜드와 정부 리콜·회수 공표를 매주 대조한 기록</description>
<language>ko</language>
<ttl>720</ttl>
${items.join('\n')}
</channel></rss>
`;
}
