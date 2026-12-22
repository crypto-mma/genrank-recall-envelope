/** Upper end of the 95% Wilson interval for k hits in n, so that a zero is never read as proof of never. */
export function wilsonUpper(hits: number, total: number): number {
  if (total === 0) return 1;
  const z2 = 1.959964 ** 2;
  const share = hits / total;
  const spread = Math.sqrt(z2 * ((share * (1 - share)) / total + z2 / (4 * total * total)));
  return Math.min(1, (share + z2 / (2 * total) + spread) / (1 + z2 / total));
}

export const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

/** "0 / 196건 (95% 상한 1.9%)": the only form in which a count of answers is shown. */
export const outOf = (hits: number, total: number) =>
  total === 0 ? '해당 답변 없음' : `${hits.toLocaleString('ko-KR')} / ${total.toLocaleString('ko-KR')}건 (95% 상한 ${percent(wilsonUpper(hits, total))})`;
