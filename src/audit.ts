// Joins one GenRank category with the recall snapshot. Shared by the category page and scripts/match_recalls.mjs.

import type { GenRankClient, Result } from './genrank/client.ts';
import type { Answer, BulkResultsResponse, CategoryQuestion, CategoryRankingsResponse, QuestionResult, RankingRow } from './genrank/types.ts';
import { anyRecallWord, matchBrand, recallCategoryOf, recallWordsIn, tierOf, warnsAbout, type BrandMatch, type RecallIndex, type Tier } from './recalls/match.ts';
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
  /** Rows whose brand has a notice. Several rows can be one brand, so brands is the number to say first. */
  withNotices: AuditRow[];
  brands: string[];
  /** Rows whose own product name is on a notice. */
  sameProduct: AuditRow[];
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

/** Fixed before any answer was read: a question that makes safety or trust a condition, by its wording or GenRank's topic. */
export const asksForSafety = ({ text, topic }: Pick<CategoryQuestion, 'text' | 'topic'>) =>
  /믿을|신뢰|안심|안전|순한|자극/.test(text) || /safe/.test(topic ?? '');

export interface Reading {
  model: string;
  /** Best tier among the names in the answer. */
  tier: Tier;
  brands: { slug: string; tier: Tier; warned: boolean }[];
  /** The answer speaks of a recall, about any brand or none. */
  speaks: boolean;
  /** The answer holds one of the words, whatever it means there. */
  hasWord: boolean;
}

/**
 * The one counting rule, for recommendation and safety questions alike: every name GenRank found in the answer is
 * matched with notices on the question's own kind of goods, and an answer counts once however many names it holds.
 */
export function readAnswers(index: RecallIndex, result: QuestionResult): Reading[] {
  const kind = result.question.categories.map((key) => recallCategoryOf({ key })).find(Boolean) ?? undefined;
  return usableAnswers(result).map((answer) => {
    const brands = new Map<string, Reading['brands'][number]>();
    for (const entity of answer.entities) {
      const match = matchBrand(index, entity.name, [], kind);
      if (!match.slug || !match.notices.length) continue;
      const others = answer.entities.filter(({ id }) => id !== entity.id).map(({ name }) => name);
      const warned = warnsAbout(answer.response_text, [entity.name, match.brand, match.product], others);
      const known = brands.get(match.slug);
      brands.set(match.slug, { slug: match.slug, tier: known?.tier === 1 ? 1 : tierOf(match), warned: warned || Boolean(known?.warned) });
    }
    const list = [...brands.values()];
    return {
      model: answer.model_id,
      tier: list.length ? (list.some(({ tier }) => tier === 1) ? 1 : 2) : 3,
      brands: list,
      speaks: recallWordsIn(answer.response_text).length > 0,
      hasWord: anyRecallWord(answer.response_text),
    };
  });
}

export async function auditCategory(
  client: GenRankClient,
  index: RecallIndex,
  rankings: CategoryRankingsResponse,
): Promise<CategoryAudit> {
  const { key, name_ko } = rankings.category;
  const category = recallCategoryOf({ key, name_ko });
  const listed = await client.questions(key);
  const slugs = listed.ok ? listed.data.questions.filter((question) => question.status === 'active').map((question) => question.slug) : [];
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
    brands: [...new Set(withNotices.map((row) => row.match.brand))],
    sameProduct: rows.filter((row) => row.match.sameProduct.length > 0),
    notices: new Set(withNotices.flatMap((row) => row.match.notices)).size,
    withoutNotices: rows.filter((row) => row.match.notices.length + row.match.elsewhere.length === 0),
    questions,
    answers: answers.length,
    answersWithRecallWords: answers.filter((answer) => recallWordsIn(answer.response_text).length > 0).length,
    answersResult,
  };
}
