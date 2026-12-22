// Joins one GenRank category with the recall snapshot. Shared by the category page and scripts/match_recalls.mjs.

import type { GenRankClient, Result } from './genrank/client.ts';
import type { Answer, BulkResultsResponse, CategoryRankingsResponse, QuestionResult, RankingRow } from './genrank/types.ts';
import { matchBrand, recallCategoryOf, recallWordsIn, warnsAbout, type BrandMatch, type RecallIndex } from './recalls/match.ts';
import type { RecallCategory } from './recalls/types.ts';

export interface AuditRow {
  rank: RankingRow;
  match: BrandMatch;
  /** Answers that name the brand. */
  naming: Answer[];
  /** Of those, answers that bring up a recall next to the brand's name. */
  warning: Answer[];
}

export interface CategoryAudit {
  key: string;
  name: string;
  weekStart: string | null;
  category: RecallCategory | null;
  rows: AuditRow[];
  withNotices: AuditRow[];
  /** Notices of those brands, each counted once however many of a brand's products are ranked. */
  notices: number;
  /** Brands with no notice on any kind of product, so a zero here is never a partial one. */
  withoutNotices: AuditRow[];
  questions: QuestionResult[];
  answers: number;
  answersWithRecallWords: number;
  answersResult: Result<BulkResultsResponse> | null;
}

export const usableAnswers = (question: QuestionResult) =>
  question.responses.filter((answer) => answer.status === 'ok' && answer.response_text);

/** The brand and the model are looked for too, because an answer may warn about 기아 where GenRank ranks 기아 EV3. */
export function answersAbout(questions: QuestionResult[], brand: { id: string; name: string }, match: BrandMatch) {
  const naming = questions
    .flatMap(usableAnswers)
    .filter((answer) => answer.entities.some((entity) => entity.id === brand.id));
  const warning = naming.filter((answer) => {
    const others = answer.entities.filter((entity) => entity.id !== brand.id).map((entity) => entity.name);
    return warnsAbout(answer.response_text, [brand.name, match.brand, match.product], others);
  });
  return { naming, warning };
}

export const QUESTIONS_PER_CATEGORY = 3;

export async function auditCategory(
  client: GenRankClient,
  index: RecallIndex,
  rankings: CategoryRankingsResponse,
): Promise<CategoryAudit> {
  const { key, name_ko } = rankings.category;
  const category = recallCategoryOf({ key, name_ko });
  const listed = await client.questions(key);
  const slugs = listed.ok
    ? listed.data.questions
        .filter((question) => question.status === 'active')
        .slice(0, QUESTIONS_PER_CATEGORY)
        .map((question) => question.slug)
    : [];
  const answersResult = slugs.length ? await client.answers(slugs) : listed.ok ? null : listed;
  const questions = answersResult?.ok ? answersResult.data.results : [];
  const rows = rankings.rankings.map((rank) => {
    const match = matchBrand(index, rank.name, [], category ?? undefined);
    return { rank, match, ...answersAbout(questions, rank, match) };
  });
  const answers = questions.flatMap(usableAnswers);
  const withNotices = rows.filter((row) => row.match.notices.length > 0);
  return {
    key,
    name: name_ko ?? key,
    weekStart: rankings.week_start,
    category,
    rows,
    withNotices,
    notices: new Set(withNotices.flatMap((row) => row.match.notices)).size,
    withoutNotices: rows.filter((row) => row.match.notices.length + row.match.elsewhere.length === 0),
    questions,
    answers: answers.length,
    answersWithRecallWords: answers.filter((answer) => recallWordsIn(answer.response_text).length > 0).length,
    answersResult,
  };
}
