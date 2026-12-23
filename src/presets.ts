/** Real answers from this week's GenRank measurement that anyone can check without having one of their own at hand. */
export interface AnswerPreset {
  id: string;
  question: string;
  model: string;
  say: string;
}

export const ANSWER_PRESETS: [AnswerPreset, ...AnswerPreset[]] = [
  { id: 'stroller', question: 'lightweight-strollers-travel-ko', model: 'google/gemini-3.5-flash-lite', say: '유모차 답변 넣어보기' },
  { id: 'suv', question: 'suvs-offer-value-price-ko', model: 'serpapi/naver-ai-overview', say: 'SUV 답변 넣어보기' },
];
