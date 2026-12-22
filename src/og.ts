import type { RecallIndex } from './recalls/match.ts';

/**
 * Picks a shared card for pages without their own PNG. scripts/generate_og_pngs.mjs draws every file named here,
 * so a card never claims a notice the page does not have.
 */
export function ogFallback(index: RecallIndex, kind: string, slug: string): string | null {
  if (kind === 'recall') {
    const record = index.byId.get(slug);
    return record ? `/og/fallback/recall-${record.recall_type}.png` : null;
  }
  if (kind === 'brand') return `/og/fallback/brand-${index.brands.get(slug)?.notices.length ? 'found' : 'clear'}.png`;
  if (kind === 'category' || kind === 'question') return `/og/fallback/${kind}.png`;
  return null;
}
