export type SourceAgency = '소비자24' | '식약처' | '국가기술표준원' | '의약품안전나라';
export type RecallCategory = 'appliances' | 'cosmetics' | 'food' | 'baby' | 'household' | 'mobility' | 'other';
export type RecallType = 'voluntary' | 'mandatory' | 'administrative';

export interface RecallRecord {
  id: string;
  /** Portal the notice was read from. */
  source_agency: SourceAgency;
  /** Agency named as the origin inside the notice, for example 국토교통부. */
  origin_agency: string;
  category: RecallCategory;
  brand_raw: string;
  company_raw: string;
  /** Keys of the brand and the company answerable for the notice. */
  brand_keys: string[];
  /** Known brands that appear only in the product name, for example on a third-party filter. */
  mention_keys: string[];
  product_name: string;
  model_numbers: string[];
  barcodes: string[];
  /** The notice covers every lot on sale rather than a list. */
  all_lots: boolean;
  made_period: string;
  recall_type: RecallType;
  /** The portal's own wording, kept because three types cannot hold every label. */
  recall_type_raw: string;
  published_date: string;
  hazard_summary: string;
  contact: string;
  official_url: string;
  collected_at_kst: string;
}

export interface SourceReport {
  portal: string;
  host: string;
  status: 'collected' | 'not_collected';
  listed: number;
  kept: number;
  note: string;
}

export interface RecallSnapshot {
  schema_version: 1;
  collected_at_kst: string;
  from: string;
  to: string;
  sources: SourceReport[];
  records: RecallRecord[];
}

export const CATEGORY_LABEL: Record<RecallCategory, string> = {
  appliances: '가전',
  cosmetics: '화장품',
  food: '식품',
  baby: '유아·어린이',
  household: '생활용품',
  mobility: '자동차·이동수단',
  other: '의약품·기타',
};

export const TYPE_LABEL: Record<RecallType, string> = {
  voluntary: '자발적 시정',
  mandatory: '강제 회수·명령',
  administrative: '행정처분',
};
