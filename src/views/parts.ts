import { genrankBrand, weekLabel } from '../genrank/links.ts';
import type { Problem, Result } from '../genrank/client.ts';
import { displayName, itemOf, type BrandMatch } from '../recalls/match.ts';
import { TYPE_LABEL, type RecallRecord } from '../recalls/types.ts';
import { html, Raw } from './html.ts';

export const DISCLAIMER =
  '브랜드 전체 품질 평가가 아니라 특정 대상 모델·제조번호의 정부 공식 공표 이력을 확인해요. 자발적 시정과 강제 회수를 구분해 공표 원문과 함께 보여 드려요.';

export const disclaimer = () => html`<p class="fairness">${DISCLAIMER}</p>`;

const svg = (body: string, size = 20) =>
  new Raw(
    `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`,
  );
export const icon = {
  envelope: svg('<path d="M2.5 5h15v10.5h-15z"/><path d="m2.5 5 7.5 6 7.5-6"/>', 24),
  scan: svg('<path d="M3 7V3.5h3.5M13.5 3.5H17V7M17 13v3.5h-3.5M6.5 16.5H3V13"/><path d="M6.5 7v6M9 7v6M11.5 7v6M13.8 7v6"/>'),
  out: svg('<path d="M8 4H4v12h12v-4M11 4h5v5M16 4l-7.5 7.5"/>', 16),
  copy: svg('<path d="M7 7h9.5v9.5H7z"/><path d="M13 7V3.5H3.500V13H7"/>'),
  share: svg('<path d="M10 12.500V3M6.500 6 10 2.500 13.500 6"/><path d="M5 9H3.500v8h13V9H15"/>'),
  photo: svg('<path d="M2.500 6h3.500l1.500-2h5L14 6h3.500v10h-15z"/><path d="M10 8a2.750 2.750 0 1 0 0 5.500A2.750 2.750 0 0 0 10 8z"/>'),
  calendar: svg('<path d="M3 5h14v12H3zM3 9h14M7 3v4M13 3v4"/>'),
  keep: svg('<path d="M3 8.500 10 3l7 5.500V17H3z"/><path d="M10 8.500v5M7.500 11h5"/>'),
};

/** 하이체어, or 스피커, 보조배터리 외 when a brand has notices on several kinds of goods. */
export const itemsOf = (records: RecallRecord[]) => {
  const items = [...new Set(records.map(itemOf))];
  return `${items.slice(0, 2).join(', ')}${items.length > 2 ? ' 외' : ''}`;
};

export type Tone = 'same' | 'brand' | 'clear';
export const NOT_FOUND = '이 표에서 공표 미발견';

/**
 * What may be said beside a product's name. Red (same) only when a notice names the product itself; a notice on
 * another product of the brand is a gray note that says which product it was.
 */
export function labelsOf(match: Pick<BrandMatch, 'sameProduct' | 'notices' | 'elsewhere' | 'wholeBrand'>): { tone: Tone; text: string }[] {
  const { sameProduct, notices, elsewhere, wholeBrand } = match;
  const rest = [...notices.filter((record) => !sameProduct.includes(record)), ...elsewhere];
  const labels: { tone: Tone; text: string }[] = [];
  if (sameProduct.length) labels.push({ tone: 'same', text: `이 제품·모델 일치 ${sameProduct.length}건` });
  if (rest.length) labels.push({ tone: 'brand', text: `${wholeBrand ? '이 브랜드 공표' : '같은 브랜드 다른 제품'} ${rest.length}건 (${itemsOf(rest)})` });
  return labels.length ? labels : [{ tone: 'clear', text: NOT_FOUND }];
}

export const ink = ({ tone, text }: { tone: Tone; text: string }) => html`<span class="ink ink-${tone}">${text}</span>`;
export const inks = (match: Parameters<typeof labelsOf>[0]) => html`<span class="inks">${labelsOf(match).map(ink)}</span>`;

/** The stamp on a result sheet, in the same three tones. */
export const stamp = (tone: Tone, small: string, big: string) =>
  html`<div class="stamp stamp-${tone}" role="img" aria-label="${small} ${big}"><span>${small}</span><strong>${big}</strong></div>`;

export const weekBadge = (weekStart: string | null | undefined) =>
  weekStart ? html`<span class="week">${weekLabel(weekStart)}</span>` : null;

/** A GenRank figure never appears without its page and its week beside it. */
export const genrankSource = (href: string, label: string, weekStart: string | null | undefined, about = '') =>
  html`<span class="source"><a href="${href}" target="_blank" rel="noopener"${about ? html` aria-label="${label}, ${about}"` : null}>${label}${icon.out}</a>${weekBadge(weekStart)}</span>`;

export const genrankBrandSource = (slug: string | null, name: string, weekStart: string | null | undefined) =>
  slug ? genrankSource(genrankBrand(slug), 'GenRank 순위', weekStart, name) : weekBadge(weekStart);

const PROBLEM: Record<Problem, [string, string]> = {
  no_key: ['이 항목의 GenRank 측정값은 아직 읽지 않았어요', '정부 공표 대조는 지금 바로 쓸 수 있어요. AI 추천 순위와 답변은 첫 화면의 카테고리에서 볼 수 있어요.'],
  unauthorized: ['GenRank가 이 서버의 요청을 거절했어요', '운영자가 연결 설정을 확인해야 해요. 정부 공표 대조는 그대로 쓸 수 있어요.'],
  not_found: ['GenRank에 이 항목이 없어요', '이름이 바뀌었거나 이번 주 순위에 들지 않았어요. 정부 공표만 보여 드려요.'],
  gone: ['GenRank 지수에서 빠진 브랜드예요', '순위는 더 이상 측정하지 않아요. 정부 공표 기록만 보여 드려요.'],
  rate_limited: ['오늘 읽을 수 있는 GenRank 요청을 다 썼어요', '잠시 뒤 새로고침해 주세요. 정부 공표 대조는 그대로 쓸 수 있어요.'],
  slow: ['GenRank 응답이 늦어지고 있어요', '6초를 기다렸지만 답이 오지 않았어요. 새로고침하면 다시 읽어 와요.'],
  unavailable: ['GenRank에서 순위를 가져오지 못했어요', '잠시 뒤 새로고침해 주세요. 정부 공표 대조는 그대로 쓸 수 있어요.'],
};

/** Says on screen when GenRank data is missing or old; silent when it is current. */
export function genrankNotice(result: Result<unknown>): Raw | null {
  if (!result.ok) {
    const [title, body] = PROBLEM[result.problem];
    return html`<div class="notice" role="status"><strong>${title}</strong><p>${body}</p></div>`;
  }
  if (result.staleSince) {
    return html`<div class="notice" role="status"><strong>조금 지난 GenRank 측정값이에요</strong>
      <p>${kst(result.staleSince)}에 저장한 값을 보여 드려요. 새 측정값을 읽으면 자동으로 바뀌어요.</p></div>`;
  }
  return null;
}

export const kst = (iso: string) => {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? iso : `${new Date(time + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')} KST`;
};

export const typeTag = (record: RecallRecord) =>
  html`<span class="type type-${record.recall_type}">${TYPE_LABEL[record.recall_type]}</span>`;

export const dotted = (date: string) => date.replaceAll('-', '.');

export const agencyOf = (record: RecallRecord) =>
  record.source_agency === '소비자24' && record.origin_agency && record.origin_agency !== '기타' ? `${record.origin_agency} · 소비자24` : record.source_agency;

export const holder = (record: RecallRecord) => record.brand_raw || displayName(record.company_raw) || '사업자 표기 없음';

/** Brand and product, without saying the brand twice when the notice already starts with it. */
export const titleOf = (record: RecallRecord, limit = Infinity) => {
  const [who, product] = [holder(record), shorten(record.product_name, limit)];
  return product.toLowerCase().startsWith(who.toLowerCase()) ? product : `${who} ${product}`;
};

export const noticeRow = (record: RecallRecord) => html`
  <li class="record">
    <div class="record-when"><time datetime="${record.published_date}">${dotted(record.published_date)}</time>${typeTag(record)}</div>
    <div class="record-what">
      <a class="record-name" href="/recall/${record.id}">${record.product_name}</a>
      <p class="record-who">${holder(record)}${record.model_numbers[0] ? html` <span class="code">${shorten(record.model_numbers[0], 28)}${record.model_numbers.length > 1 ? ` 외 ${record.model_numbers.length - 1}` : ''}</span>` : null}</p>
      <p class="record-why">${record.hazard_summary || '사유는 공표 원문에 있어요.'}</p>
    </div>
    <a class="record-link" href="${record.official_url}" target="_blank" rel="noopener">${agencyOf(record)} 원문${icon.out}</a>
  </li>`;

export const shorten = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

/** Works as a plain form without script; app.js answers in place when it can. */
export const modelChecker = (options: { action: string; brand?: string; recall?: string; value?: string; result?: Raw | null; example?: string | undefined }) => html`
  <form class="checker" action="${options.action}" method="get" data-checker data-brand="${options.brand ?? ''}" data-recall="${options.recall ?? ''}">
    <label for="model">라벨에 적힌 모델명·제조번호·바코드</label>
    <div class="field-row">
      <input id="model" name="model" type="text" value="${options.value ?? ''}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${options.example ?? '라벨 글자 그대로'}" required minlength="3">
      <button class="button button-ink" type="submit">대조하기</button>
      <button class="button button-line" type="button" data-scan="model">${icon.scan}라벨 스캔</button>
    </div>
    <output class="verdict" aria-live="polite" data-verdict>${options.result ?? null}</output>
  </form>`;

export function inquiryText(record: RecallRecord, model = ''): string {
  const who = holder(record);
  return [
    `안녕하세요. ${who} 제품을 쓰고 있는 소비자입니다.`,
    `${dotted(record.published_date)} ${agencyOf(record)}에 공표된 "${record.product_name}" 건(${TYPE_LABEL[record.recall_type]})과 관련해 문의드립니다.`,
    '',
    `- 제 제품 모델명·제조번호: ${model || '(라벨에 적힌 번호를 적어 주세요)'}`,
    `- 공표 사유: ${record.hazard_summary || '공표 원문 참고'}`,
    `- 공표 원문: ${record.official_url}`,
    '',
    '제 제품이 대상에 해당하는지, 해당한다면 교환·환불·수리 중 어떤 조치를 어떤 절차로 받을 수 있는지 안내 부탁드립니다.',
  ].join('\n');
}

export const inquiry = (record: RecallRecord, model = '') => html`
  <section class="tear" aria-labelledby="inquiry-title">
    <h2 id="inquiry-title">교환·환불 문의 문구</h2>
    <p>공표 내용을 채워 두었어요. 모델명만 확인하고 고객센터나 판매처에 보내세요.${record.contact ? html` 공표문에 적힌 문의처: <strong>${record.contact}</strong>` : null}</p>
    <textarea id="inquiry" rows="11" readonly data-template>${inquiryText(record, model)}</textarea>
    <div class="actions">
      <button class="button button-ink" type="button" data-copy="inquiry">${icon.copy}문구 복사하기</button>
      <a class="button button-line" href="${record.official_url}" target="_blank" rel="noopener">공표 원문 열기${icon.out}</a>
    </div>
  </section>`;

/** Words a person sends on. Dates and the disclaimer are part of the text, so they cannot be dropped on the way. */
export const familyText = (name: string) => `집에 ${name} 있어? 정부 공표 대상 모델인지 번호만 넣어 확인해 봐`;

export function tradeText(name: string, match: Pick<BrandMatch, 'sameProduct' | 'notices' | 'elsewhere' | 'wholeBrand'>, date: string): string {
  const { sameProduct, notices, elsewhere } = match;
  const others = [...notices, ...elsewhere];
  const verdict = sameProduct.length
    ? `이 이름이 적힌 정부 공표 ${sameProduct.length}건, 제조번호 확인 필요`
    : others.length
      ? `${match.wholeBrand ? '모델 번호 대조 필요, 이' : '이 제품명의 정부 공표 미발견, 같은'} 브랜드 공표 ${others.length}건(${itemsOf(others)})`
      : '정부 공표 미발견';
  return `${name}, ${date} 기준 ${verdict}(당일 기준 참고용 · 안전 보증 아님)`;
}

export const shareRow = (options: { url: string; share: string; trade?: string }) => html`
  <div class="actions share-row">
    <button class="button button-line" type="button" data-share data-text="${options.share}" data-url="${options.url}">${icon.share}<span data-label>공유하기</span></button>
    ${options.trade ? html`<button class="button button-line" type="button" data-copy-text="${options.trade} ${options.url}">${icon.copy}<span data-label>중고거래 확인용 링크 복사</span></button>` : null}
  </div>`;

export const keepButton = (item: { brand: string; slug: string; model?: string; category: string; recall?: string }) => html`
  <button class="button button-line" type="button" data-keep data-brand="${item.brand}" data-slug="${item.slug}" data-model="${item.model ?? ''}" data-category="${item.category}" data-recall="${item.recall ?? ''}">${icon.keep}<span data-keep-label>내 집 보관함에 넣기</span></button>`;
