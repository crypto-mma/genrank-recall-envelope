// Finds what looks like a model code or barcode in text read off a label or pasted from an answer.
// Shared by the browser and the server, so both offer the same candidates.

const UNIT = /^(?:\d+(?:[.,]\d+)?(?:mah|wh|ah|kw|w|v|hz|ghz|mhz|ml|l|mg|g|kg|cm|mm|m|gb|tb|k|a|in|x)|\d+x\d+(?:x\d+)?(?:mm|cm)?|ip\d\d|ipx\d|usb\d|qi\d|wifi\d|[45]g|bt\d|no\d|ver\d|iso\d+|kc\d*)$/i;

/**
 * @param {string} text
 * @returns {string[]} Codes as written, most code-like first, at most eight.
 */
export function modelCodes(text) {
  const found = new Map();
  for (const [raw] of text.normalize('NFKC').matchAll(/(?<![A-Za-z0-9])[A-Za-z0-9](?:[A-Za-z0-9/_.-]*[A-Za-z0-9])?(?![A-Za-z0-9])/g)) {
    const plain = raw.replace(/[^A-Za-z0-9]/g, '');
    const mixed = /[A-Za-z]/.test(plain) && /\d/.test(plain) && plain.length >= 4 && plain.length <= 24;
    const barcode = /^(?:\d{8}|\d{12,14})$/.test(raw);
    if ((!mixed && !barcode) || UNIT.test(raw) || /^(?:https?|www)/i.test(raw)) continue;
    // Labels print codes in capitals, usually with a dash or right after the word 모델 or MODEL.
    const near = text.slice(Math.max(0, text.indexOf(raw) - 14), text.indexOf(raw));
    const score = (/모델|형식|model|m\/n|p\/n|품번/i.test(near) ? 4 : 0) + (raw === raw.toUpperCase() ? 2 : 0) + (raw.includes('-') ? 1 : 0) + (barcode ? -1 : 0);
    found.set(raw, Math.max(score, found.get(raw) ?? -9));
  }
  return [...found].sort((a, b) => b[1] - a[1]).map(([code]) => code).slice(0, 8);
}

/** Most products one shared box address may carry. */
export const MOST_ITEMS = 30;

/**
 * @typedef {{ brand: string, model: string, recall: string }} BoxItem
 * @param {BoxItem[]} items
 * @returns {string} The box as one URL-safe word.
 */
export function encodeBox(items) {
  const rows = items.slice(0, MOST_ITEMS).map(({ brand, model, recall }) => (recall ? [brand, model, recall] : model ? [brand, model] : [brand]));
  const bytes = new TextEncoder().encode(JSON.stringify(rows));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/**
 * @param {string} code
 * @returns {BoxItem[] | null} Null when the address was cut or changed on the way.
 */
export function decodeBox(code) {
  try {
    const bytes = Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
    const rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!Array.isArray(rows) || !rows.length) return null;
    const text = (/** @type {unknown} */ value) => (typeof value === 'string' ? value.normalize('NFC').replace(/\p{C}+/gu, ' ').trim().slice(0, 60) : '');
    const items = rows.slice(0, MOST_ITEMS).flatMap((row) => (Array.isArray(row) && text(row[0]) ? [{ brand: text(row[0]), model: text(row[1]), recall: text(row[2]) }] : []));
    return items.length ? items : null;
  } catch {
    return null;
  }
}
