import { genrankBrand, weekLabel } from '../genrank/links.ts';
import type { Problem, Result } from '../genrank/client.ts';
import { displayName, itemOf, type BrandMatch } from '../recalls/match.ts';
import { TYPE_LABEL, type RecallRecord } from '../recalls/types.ts';
import { html, Raw } from './html.ts';

export const DISCLAIMER =
  '브랜드 전체 품질 평가가 아니라 특정 대상 모델·제조번호의 정부 공식 공표 이력을 확인해요. 자발적 시정과 강제 회수를 구분해 공표 원문과 함께 보여 드려요.';

export const disclaimer = () => html`<p class="fairness">${DISCLAIMER}</p>`;

const svg = (body: string, size = 20, box = 20, width = 1.5) =>
  new Raw(
    `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`,
  );
export const icon = {
  /** The site's own mark: an envelope with an inspection stamp struck over its corner. */
  mark: svg('<path d="M12.5 19H5.2A2.2 2.2 0 0 1 3 16.8V7.2A2.2 2.2 0 0 1 5.2 5h13.6A2.2 2.2 0 0 1 21 7.2V9.5"/><path d="m3.6 6.8 8.4 6 5-3.6"/><circle cx="18" cy="17" r="4"/><path d="m16.3 17.1 1.2 1.2 2.2-2.5"/>', 23, 24, 1.8),
  scan: svg('<path d="M3 7V3.5h3.5M13.5 3.5H17V7M17 13v3.5h-3.5M6.5 16.5H3V13"/><path d="M6.5 7v6M9 7v6M11.5 7v6M13.8 7v6"/>'),
  out: svg('<path d="M8 7h9v9M17 7 7 17"/>', 13, 24, 2),
  copy: svg('<path d="M7 7h9.5v9.5H7z"/><path d="M13 7V3.5H3.5V13H7"/>'),
  share: svg('<path d="M10 12.5V3M6.5 6 10 2.5 13.5 6"/><path d="M5 9H3.5v8h13V9H15"/>'),
  photo: svg('<path d="M2.5 6h3.5l1.5-2h5L14 6h3.5v10h-15z"/><path d="M10 8a2.75 2.75 0 1 0 0 5.5A2.75 2.75 0 0 0 10 8z"/>'),
  feed: svg('<path d="M4 9a7 7 0 0 1 7 7M4 4a12 12 0 0 1 12 12"/><circle cx="5" cy="15" r="1"/>'),
  calendar: svg('<path d="M3 5h14v12H3zM3 9h14M7 3v4M13 3v4"/>'),
  keep: svg('<path d="M3 8.5 10 3l7 5.5V17H3z"/><path d="M10 8.5v5M7.5 11h5"/>'),
};
/** The open flap along the top of an envelope card. It stretches with the card; its line keeps one weight. */
export const flap = new Raw('<svg class="flap" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0 50 9.5 100 0" vector-effect="non-scaling-stroke"/></svg>');
export const chevron = new Raw('<svg class="chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>');

/** What a list row is about, drawn in one line weight and one colour. */
const goods = (body: string) => svg(body, 20, 24, 1.7);
const GOODS: Record<'nothing' | 'stroller' | 'seat' | 'chair' | 'battery' | 'car' | 'medicine' | 'bottle' | 'food' | 'appliance' | 'thing', Raw> = {
  nothing: goods('<path d="M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5M9 14.2l2.2 2.2 4-4.2"/>'),
  stroller: goods('<path d="M4.5 10.5A7 7 0 0 1 11.5 3.5v7H4.5ZM4.5 10.5h12.2l2-4.5H21M4.5 10.5c.3 3.2 2.4 5 5.2 5h2.6c2.4 0 4-1.8 4.4-5"/><circle cx="7.5" cy="19" r="1.7"/><circle cx="15" cy="19" r="1.7"/>'),
  seat: goods('<path d="M7.5 4.5c2.2-1 4 .2 4.3 2.3l.9 5.7h4.1c1.7 0 2.7 1 2.7 2.4s-1 2.6-2.7 2.6H10c-1.5 0-2.5-.9-2.8-2.4L5.6 7.6c-.3-1.5.5-2.6 1.9-3.1ZM8 20.5h10"/>'),
  chair: goods('<path d="M8 3.5v8.5h8.5M8 9h10.5M7.8 12 5.5 20.5M16 12l2.5 8.5M7 16.5h10.2"/>'),
  battery: goods('<path d="M7 5.5h10v15H7zM10 5.5v-2h4v2M12.5 9.5l-2.5 4h4l-2.5 4"/>'),
  car: goods('<path d="M3.5 17v-4.5l2-5.5h13l2 5.5V17zM3.5 12.5h17M6 17v2M18 17v2M7 14.8h1M16 14.8h1"/>'),
  medicine: goods('<path d="m5 13 8-8a4.24 4.24 0 0 1 6 6l-8 8a4.24 4.24 0 0 1-6-6ZM9 9l6 6"/>'),
  bottle: goods('<path d="M9 9h6a2 2 0 0 1 2 2v9.5H7V11a2 2 0 0 1 2-2ZM10 9V3.5h4V9M10 14h4"/>'),
  food: goods('<path d="M4 11h16a8 8 0 0 1-5 7.4v2.1H9v-2.1A8 8 0 0 1 4 11ZM9 7.5v-3M12 7.5v-3M15 7.5v-3"/>'),
  appliance: goods('<path d="M9 3.5V8M15 3.5V8M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0ZM12 17v3.5"/>'),
  thing: goods('<path d="m4 8 8-4.5L20 8v8.5L12 21l-8-4.5ZM4 8l8 4.5L20 8M12 12.5V21"/>'),
};
const BY_CATEGORY = { mobility: GOODS.car, other: GOODS.medicine, cosmetics: GOODS.bottle, food: GOODS.food, appliances: GOODS.appliance, baby: GOODS.thing, household: GOODS.thing };
const BY_NAME: [RegExp, Raw][] = [[/카시트/, GOODS.seat], [/유모차/, GOODS.stroller], [/의자|체어/, GOODS.chair], [/배터리|충전/, GOODS.battery]];
/** The goods the notice is on, or a checked paper when there is no notice. */
export const goodsIcon = (record: RecallRecord | undefined): Raw =>
  record ? (BY_NAME.find(([words]) => record.category !== 'mobility' && words.test(record.product_name))?.[1] ?? BY_CATEGORY[record.category]) : GOODS.nothing;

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

/** The whole label, as it stands inside an opened row. */
export const ink = ({ tone, text }: { tone: Tone; text: string }) => html`<span class="ink ink-${tone}">${text}</span>`;

/** The words on a stamp: the finding, and under it the day of the notice or the goods it is on. */
export function stampWords(match: Parameters<typeof labelsOf>[0]) {
  const { tone, text } = labelsOf(match)[0] as { tone: Tone; text: string };
  const notice = match.sameProduct[0] ?? match.notices[0] ?? match.elsewhere[0];
  return { tone, text, notice, big: pillText({ tone, text }), under: !notice ? '2024년 이후' : tone === 'same' ? dotted(notice.published_date) : shorten(itemOf(notice), 9) };
}

/** The stamp struck beside a sentence. */
export function stamp(match: Parameters<typeof labelsOf>[0]): Raw {
  const { tone, text, notice, big, under } = stampWords(match);
  const body = html`<b>${big}</b><span>${under}</span>`;
  return notice ? html`<a class="stamp stamp-${tone}" href="/recall/${notice.id}" title="${text}">${body}</a>` : html`<span class="stamp stamp-${tone}" title="${text}">${body}</span>`;
}

/** Everything that keeps an envelope alive after this visit: the picture, the link, the Monday reminder and the feed. */
export const sendRow = (code: string, origin: string) => html`<div class="send">
      <a class="button button-ink" href="/api/stamp-card?b=${code}" download="recall-envelope.svg" data-stamp-card>${icon.photo}<span data-label>도장 카드 저장</span></a>
      <button class="button button-line" type="button" data-copy-text="${origin}/box?b=${code}">${icon.copy}<span data-label>이 봉투 링크 복사</span></button>
      <a class="button button-line" href="/box.ics?b=${code}">${icon.calendar}월요일 알림 .ics</a>
      <a class="button button-line" href="/feed.xml?b=${code}">${icon.feed}주간 변동 RSS</a>
    </div>`;

/** Nothing to show is still an answer: what happened, what to try, and a button that does it. */
export const emptyState = (title: string, body: string | Raw, actions: Raw, heading: 'h2' | 'p' = 'h2') => html`<div class="empty" data-empty>
  <span class="empty-mark">${icon.mark}</span>
  ${heading === 'h2' ? html`<h2>${title}</h2>` : html`<p class="answer">${title}</p>`}
  <p>${body}</p>
  <div class="actions">${actions}</div>
</div>`;

/** The same label in two words for the end of a list row. 공표 없음 means nothing was found in this table. */
export const pillText = ({ tone, text }: { tone: Tone; text: string }) => {
  const count = /\d+건/.exec(text)?.[0] ?? '';
  return tone === 'same' ? `일치 ${count}` : tone === 'clear' ? '공표 없음' : `${text.startsWith('이 브랜드') ? '브랜드 공표' : '다른 제품'} ${count}`;
};
export const pill = (label: { tone: Tone; text: string }) => html`<span class="ink ink-${label.tone}" title="${label.text}">${pillText(label)}</span>`;
export const pills = (labels: { tone: Tone; text: string }[]) => html`<span class="inks">${labels.map(pill)}</span>`;
export const inks = (match: Parameters<typeof labelsOf>[0]) => pills(labelsOf(match));

/** The line under a name: what the notice is on, and for a brand's other product, that it is not this one. */
export function noteOf({ sameProduct, notices, elsewhere, wholeBrand }: Parameters<typeof labelsOf>[0]): string | Raw {
  const [latest] = sameProduct;
  if (latest) return sameProduct.length > 1 ? `최근 공표 ${dotted(latest.published_date)}` : `${TYPE_LABEL[latest.recall_type]} 공표 · ${dotted(latest.published_date)}`;
  const rest = [...notices, ...elsewhere];
  if (!rest.length) return '2024년 이후 공표 미발견';
  const about = `${itemsOf(rest)} 공표`;
  // On a phone a long kind of goods takes the whole line; the pill beside it already says it is another product.
  return html`${about}<span${about.length > 7 ? new Raw(' class="wide"') : null}> · ${wholeBrand ? '모델 번호로 확인' : '이 제품 아님'}</span>`;
}

/** One name, one line and one pill; everything else waits inside. */
export const txRow = (row: { icon: Raw; title: string; note: string | Raw; pill: Raw; detail: Raw }) => html`
  <details class="tx-row">
    <summary><span class="tx-icon">${row.icon}</span><span class="tx-main"><b class="tx-title">${row.title}</b><span class="tx-sub">${row.note}</span></span>${row.pill}${chevron}</summary>
    <div class="tx-detail">${row.detail}</div>
  </details>`;

export const folded = (label: string | Raw, body: Raw, options: { id?: string; kind?: string; aside?: string | Raw; open?: boolean } = {}) =>
  html`<details class="${options.kind ?? 'drawer'}"${options.id ? html` id="${options.id}"` : null}${options.open ? new Raw(' open') : null}><summary><span>${label}</span>${options.aside ? html`<span class="fold-aside">${options.aside}</span>` : null}${chevron}</summary>${body}</details>`;

export const weekBadge = (weekStart: string | null | undefined) =>
  weekStart ? html`<span class="week">${weekLabel(weekStart)}</span>` : null;

/** A GenRank figure never appears without its page and its week beside it. */
export const genrankSource = (href: string, label: string, weekStart: string | null | undefined, about = '') =>
  html`<span class="source"><a href="${href}" target="_blank" rel="noopener noreferrer"${about ? html` aria-label="${label}, ${about}"` : null}>${label}${icon.out}</a>${weekBadge(weekStart)}</span>`;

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
  // 스토케 (Stokke) and 스토케 요요3 name the brand in two spellings.
  const bare = who.replace(/\s*\([^)]*\)$/, '');
  return product.toLowerCase().startsWith((bare || who).toLowerCase()) ? product : `${who} ${product}`;
};

export const noticeRow = (record: RecallRecord) => html`
  <li class="record">
    <span class="tx-icon">${goodsIcon(record)}</span>
    <div class="record-what">
      <a class="record-name" href="/recall/${record.id}">${record.product_name}</a>
      <p class="record-who"><time datetime="${record.published_date}">${dotted(record.published_date)}</time> · ${holder(record)}${record.model_numbers[0] ? html` · <span class="code">${shorten(record.model_numbers[0], 28)}${record.model_numbers.length > 1 ? ` 외 ${record.model_numbers.length - 1}` : ''}</span>` : null}</p>
      <p class="record-why">${record.hazard_summary || '사유는 공표 원문에 있어요.'}</p>
      <a class="record-link" href="${record.official_url}" target="_blank" rel="noopener">${agencyOf(record)} 원문${icon.out}</a>
    </div>
    ${typeTag(record)}
  </li>`;

export const shorten = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

/** Works as a plain form without script; app.js answers in place when it can. */
export const modelChecker = (options: { action: string; brand?: string; recall?: string; value?: string; result?: Raw | null; example?: string | undefined }) => html`
  <form class="checker" action="${options.action}" method="get" data-checker data-brand="${options.brand ?? ''}" data-recall="${options.recall ?? ''}">
    <label for="model">라벨에 적힌 모델명·제조번호·바코드</label>
    <div class="field-row">
      <input id="model" name="model" type="text" value="${options.value ?? ''}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${options.example ?? '라벨 글자 그대로'}" required minlength="3">
      <button class="button button-line" type="button" data-scan="model">${icon.scan}라벨 스캔</button>
    </div>
    <button class="button button-ink" type="submit">대조하기</button>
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

/** The letter is ready to copy in one tap and folded away until someone wants to read it. */
export const inquiry = (record: RecallRecord, model = '') => html`
  <button class="button button-ink" type="button" data-copy="inquiry">${icon.copy}<span data-label>교환·환불 문의 복사</span></button>
  ${folded('문의 문구 미리 보기', html`
    <p>공표 내용을 채워 두었어요. 모델명만 확인하고 고객센터나 판매처에 보내세요.${record.contact ? html` 공표문에 적힌 문의처: <strong>${record.contact}</strong>` : null}</p>
    <textarea id="inquiry" rows="11" readonly aria-label="교환·환불 문의 문구" data-template>${inquiryText(record, model)}</textarea>`, { kind: 'drawer letter' })}`;

/** Everything to do after the check, in one card. */
export const nextSteps = (options: { keep: Parameters<typeof keepButton>[0]; send: Parameters<typeof shareRow>[0]; letter: Raw | null }) => html`
<section class="card" aria-labelledby="next-title">
  <h2 id="next-title">다음에 할 일</h2>
  ${options.letter}
  <div class="steps">${keepButton(options.keep)}${shareRow(options.send)}</div>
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
