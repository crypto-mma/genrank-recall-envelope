const SITE = 'https://www.genrank.com/ko-kr';

export const genrankHome = SITE;
export const genrankCategory = (key: string) => `${SITE}/c/${encodeURIComponent(key)}`;
export const genrankBrand = (slug: string) => `${SITE}/e/${encodeURIComponent(slug)}`;
export const genrankQuestion = (slug: string) => `${SITE}/q/${encodeURIComponent(slug)}`;

/** Week label used on the site: the ISO week that holds the Monday after GenRank's Sunday start. */
export function weekLabel(weekStart: string): string {
  const monday = new Date(Date.parse(`${weekStart}T00:00:00Z`) + 86_400_000);
  const thursday = new Date(monday.getTime() + 3 * 86_400_000);
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.floor((thursday.getTime() - yearStart) / (7 * 86_400_000)) + 1;
  return `${thursday.getUTCFullYear()}-${String(week).padStart(2, '0')}주 (${weekStart})`;
}

/** 2026-52, the form used in addresses and file names. */
export const weekId = (weekStart: string) => weekLabel(weekStart).slice(0, 7);
