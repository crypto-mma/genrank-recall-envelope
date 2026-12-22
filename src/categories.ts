import type { RecallCategory } from './recalls/types.ts';

/** Shopping categories shown first, in the order people tend to check before paying. */
export const FRONT_KEYS = [
  'products-electronics-power',
  'products-baby-strollers',
  'products-vehicles-suvs',
  'products-health-vitamins',
  'products-home-bedding',
  'products-beauty-suncare',
];

/** GenRank category read beside a notice, one per kind so that thousands of notices share a few weekly calls. */
export const NEIGHBOURS: Record<RecallCategory, string> = {
  appliances: 'products-home-air',
  baby: 'products-baby-strollers',
  mobility: 'products-vehicles-suvs',
  food: 'products-food',
  cosmetics: 'products-beauty-skincare',
  household: 'products-home',
  other: 'products-health',
};
