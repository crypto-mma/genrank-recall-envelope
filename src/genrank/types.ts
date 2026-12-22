// Shapes follow https://www.genrank.com/api/v2/docs (OpenAPI 3.1.0). Only the fields this app reads are typed.

export interface Meta {
  week_start: string | null;
  methodology_version: string | null;
  generated_at: string;
}
export interface Run {
  week_start: string;
  scope: 'national' | 'regional';
  status: 'running' | 'completed' | 'failed';
  questions_total: number | null;
  questions_completed: number | null;
  completed_at: string | null;
}
export interface RunsResponse {
  meta: Meta;
  runs: Run[];
}
export interface EntityRef {
  id: string;
  slug: string | null;
  name: string;
}
export interface Category {
  key: string;
  name_ko: string | null;
  name_en: string;
  level: number;
  parent_key: string | null;
  questions: number;
  brands: number;
  leaders: (EntityRef & { score: number | null })[];
}
export interface CategoriesResponse {
  meta: Meta;
  total: number;
  categories: Category[];
}
export interface RankingRow extends EntityRef {
  rank: number;
  score: number | null;
  previous_rank: number | null;
}
export interface CategoryRankingsResponse {
  meta: Meta;
  category: { key: string; name_ko: string | null };
  week_start: string | null;
  previous_week: string | null;
  total: number;
  rankings: RankingRow[];
}
export interface CategoryQuestion {
  slug: string;
  text: string;
  topic?: string | null;
  status: 'active' | 'retired';
  replaced_by: string | null;
}
export interface CategoryQuestionsResponse {
  meta: Meta;
  questions: CategoryQuestion[];
  total: number;
}
export interface Answer {
  model_id: string;
  measured_at: string;
  week_start: string;
  response_text: string;
  entities: EntityRef[];
  citations: { url: string; domain: string | null; title: string | null }[];
  status: 'ok' | 'empty' | 'failed';
}
export interface QuestionResult {
  question: {
    slug: string;
    text: string;
    status: 'active' | 'retired';
    replaced_by: string | null;
    categories: string[];
  };
  week_start: string | null;
  models: { model_id: string; name: string }[];
  responses: Answer[];
  entities: EntityRef[];
}
export type QuestionResultsResponse = QuestionResult & { meta: Meta };
export interface BulkResultsResponse {
  meta: Meta;
  results: QuestionResult[];
  missing: string[];
  unchanged: string[];
}
export interface EntityOverviewResponse {
  meta: Meta;
  entity: EntityRef & { aliases: string[] };
  categories: { key: string; name_ko: string | null; rank: number; total: number | null; mentions_4w: number }[];
  questions: { slug: string; text: string; status: 'active' | 'retired' }[];
}
export interface EntitySearchResponse {
  meta: Meta;
  entities: (EntityRef & { aliases: string[]; match?: { kind: string; score: number } })[];
}
