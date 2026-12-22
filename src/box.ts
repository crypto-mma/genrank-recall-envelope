// A home box as an address: no account and no database, so whoever has the link sees the same sheet.

import { decodeBox, encodeBox, type BoxItem } from '../public/codes.js';
import { checkModel, matchBrand, type BrandMatch, type RecallIndex } from './recalls/match.ts';
import type { RecallRecord } from './recalls/types.ts';

export { decodeBox, encodeBox, type BoxItem };

export interface BoxLine {
  item: BoxItem;
  name: string;
  match: BrandMatch;
  /** The notice whose listed number is exactly the one kept in the box. */
  hit: RecallRecord | null;
  /** The notice the item was kept from, when its number has not been checked yet. */
  kept: RecallRecord | null;
}

export function readLines(index: RecallIndex, items: BoxItem[]): BoxLine[] {
  return items.map((item) => {
    const name = [item.brand, item.model].filter(Boolean).join(' ');
    const match = matchBrand(index, name);
    const kept = index.byId.get(item.recall) ?? null;
    const pool = [...new Set([...(kept ? [kept] : []), ...match.notices, ...(match.notices.length ? [] : matchBrand(index, item.brand).notices)])];
    const hit = item.model ? (pool.find((record) => checkModel(record, item.model).verdict === 'exact') ?? null) : null;
    return { item, name, match, hit, kept };
  });
}

/** One short line for the calendar. */
export const lineText = ({ item, name, match, hit, kept }: BoxLine) => {
  if (hit) return `${name}: 공표된 번호와 일치 (${hit.published_date})`;
  if (kept) return `${name}: 공표가 나온 제품, 라벨 번호 확인 필요`;
  const { length } = match.notices;
  return match.sameProduct.length ? `${name}: 이 제품 이름의 공표 ${match.sameProduct.length}건, 번호 확인 필요` : length ? `${name}: 이 브랜드 공표 ${length}건${item.model ? ', 이 번호는 목록에 없음' : ''}` : `${name}: 이 표에서 공표 미발견`;
};

const escaped = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

/** Lines of a calendar file may hold 75 bytes; longer ones continue after a space. */
const fold = (line: string) => {
  const parts: string[] = [];
  let part = '';
  let bytes = 0;
  for (const char of line) {
    const size = new TextEncoder().encode(char).length;
    if (bytes + size > 73) {
      parts.push(part);
      part = '';
      bytes = 0;
    }
    part += char;
    bytes += size;
  }
  return [...parts, part].join('\r\n ');
};

const compact = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

/** A reminder every Monday morning, the day after GenRank opens a new week. Subscribed calendars pick up new results. */
export function boxCalendar(options: { lines: BoxLine[]; code: string; origin: string; collectedAt: string; weekStart: string }): string {
  const { lines, code, origin, collectedAt, weekStart } = options;
  const url = lines.length ? `${origin}/box?b=${code}` : `${origin}/box`;
  const monday = new Date(Date.parse(`${weekStart}T00:00:00Z`) + 8 * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '');
  let hash = 0x811c9dc5;
  for (const char of code) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  const found = lines.filter(({ hit }) => hit).length;
  const summary = !lines.length ? '집에 있는 제품, 새 정부 공표 대조' : found ? `집에 있는 제품 ${found}개, 공표 대상 번호와 일치` : `집에 있는 제품 ${lines.length}개, 새 정부 공표 대조`;
  const description = [`정부 공표 ${collectedAt.slice(0, 10)} 수집 기준`, ...(lines.length ? lines.map(lineText) : ['보관함에 제품을 담아 주소를 다시 구독하면 제품별 결과가 여기에 적혀요.']), '당일 기준 참고용이고 안전 보증이 아니에요.', url].join('\n');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//recall-envelope//home box//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaped('리콜 봉투 우리 집 점검')}`,
    'X-WR-TIMEZONE:Asia/Seoul',
    'REFRESH-INTERVAL;VALUE=DURATION:P1D',
    'X-PUBLISHED-TTL:P1D',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Seoul',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0900',
    'TZOFFSETTO:+0900',
    'TZNAME:KST',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:box-${hash.toString(16).padStart(8, '0')}@recall-envelope`,
    `DTSTAMP:${compact(collectedAt)}`,
    `DTSTART;TZID=Asia/Seoul:${monday}T090000`,
    'DURATION:PT15M',
    'RRULE:FREQ=WEEKLY;BYDAY=MO',
    `SUMMARY:${escaped(summary)}`,
    `DESCRIPTION:${escaped(description)}`,
    `URL:${url}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escaped(summary)}`,
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].map(fold).join('\r\n');
}
