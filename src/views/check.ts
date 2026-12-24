import type { CheckedAnswer, Mention } from '../answer-check.ts';
import { MOST_TEXT } from '../answer-check.ts';
import { encodeBox } from '../box.ts';
import { genrankBrand, genrankCategory, genrankQuestion, weekLabel } from '../genrank/links.ts';
import { latestWeek } from '../weeks.ts';
import { changeOf, weekBefore } from '../watch.ts';
import type { AnswerPreset } from '../presets.ts';
import { ANSWER_PRESETS } from '../presets.ts';
import { html, Raw } from './html.ts';
import { agencyOf, dotted, emptyState, flap, folded, genrankSource, goodsIcon, icon, ink, labelsOf, noteOf, pill, sendRow, shorten, stamp, tradeText, txRow, type Tone } from './parts.ts';

/** Where a checked answer came from. Absent for text someone pasted in. */
export interface AnswerSource {
  preset: AnswerPreset;
  asked: string;
  surface: string;
  week: string | null;
}

export interface Checked {
  answer: CheckedAnswer;
  source: AnswerSource | null;
  /** Day the notices were collected, as written on the copied sentence. */
  noticesAt: string;
  origin: string;
}

const toneOf = (mention: Mention): Tone => labelsOf(mention.match)[0]?.tone ?? 'clear';

/** 부가부 beside 부가부 버터플라이 would say the same notice twice, so the bare brand gives way to its product. */
export function distinct(mentions: Mention[]): Mention[] {
  return mentions.filter((mention) => !(mention.match.wholeBrand && mention.match.slug && mentions.some((other) => other !== mention && other.match.slug === mention.match.slug && !other.match.wholeBrand)));
}

const plain = (text: string) => text.replace(/\*+/g, '');

/** One line of the answer with every named product underlined. */
function marked(answer: CheckedAnswer, row: number): Raw {
  const line = answer.lines[row] ?? '';
  let at = 0;
  const parts = answer.spans.filter((span) => span.line === row).map((span) => {
    const before = line.slice(at, span.start);
    at = span.end;
    return html`${plain(before)}<span class="named named-${toneOf(answer.mentions[span.mention] as Mention)}">${plain(line.slice(span.start, span.end))}</span>`;
  });
  return html`${parts}${plain(line.slice(at))}`;
}

/** The whole answer in its own words, with the label under the line that names a product first. */
export function stampedLines(answer: CheckedAnswer): Raw {
  const shown = new Set<Mention>();
  const kept = new Set(distinct(answer.mentions));
  return html`<ol class="stamped quote">${answer.lines.map((_, row) => {
    const spans = answer.spans.filter((span) => span.line === row);
    const fresh = [...new Set(spans.map((span) => answer.mentions[span.mention] as Mention))].filter((mention) => kept.has(mention) && !shown.has(mention));
    for (const mention of fresh) shown.add(mention);
    return html`<li>
      <p>${marked(answer, row)}</p>
      ${fresh.length ? html`<p class="line-stamps">${fresh.map((mention) => html`<span class="line-stamp">${fresh.length > 1 ? html`<span class="stamp-for">${mention.name}</span>` : null}${labelsOf(mention.match).slice(0, 1).map(ink)}</span>`)}</p>` : null}
    </li>`;
  })}</ol>`;
}

/** Where the answer names it first, with a little of what it goes on to say when that line is only the name. */
function excerpt(answer: CheckedAnswer, mention: Mention): Raw | null {
  const row = answer.spans.find((span) => answer.mentions[span.mention] === mention)?.line;
  if (row === undefined) return null;
  const about = (answer.lines[row] ?? '').length < 60
    ? answer.lines.slice(row + 1, row + 3).filter((_, at) => !answer.spans.some((span) => span.line === row + 1 + at)).sort((a, b) => b.length - a.length)[0]
    : undefined;
  return html`<div class="quote"><p>${marked(answer, row)}</p>${about ? html`<p>${shorten(plain(about).replace(/^·\s*/, ''), 90)}</p>` : null}</div>`;
}

/** The sentence that names a product, cut out of a long line, with the name underlined. */
function sentence(answer: CheckedAnswer, mention: Mention): Raw | null {
  const span = answer.spans.find((each) => answer.mentions[each.mention] === mention);
  if (!span) return null;
  const line = answer.lines[span.line] ?? '';
  const start = Math.max(0, ...[...line.slice(0, span.start).matchAll(/[.!?]\s+/g)].map((stop) => stop.index + stop[0].length));
  const before = plain(line.slice(start, span.start)).replace(/^\s*·\s*/, '');
  const after = plain(line.slice(span.end)).split(/(?<=[.!?])\s/)[0] ?? '';
  // A line that only names the product is followed by what the answer says about it.
  const more = line.length < 60
    ? answer.lines.slice(span.line + 1, span.line + 3).filter((_, at) => !answer.spans.some((each) => each.line === span.line + 1 + at)).sort((a, b) => b.length - a.length)[0]
    : undefined;
  return html`<p>${before.length > 34 ? `…${before.slice(-33)}` : before}<span class="named named-${toneOf(mention)}">${plain(line.slice(span.start, span.end))}</span>${shorten(after, 46)}</p>${more ? html`<p class="more">${shorten(plain(more).replace(/^·\s*(?:특징:\s*)?/, '').split(/(?<=[.!?])\s/)[0] ?? '', 60)}</p>` : null}`;
}

const rankOf = ({ place, slug, name }: Mention, complete: boolean) => {
  if (!place) {
    return html`${complete ? '이번 주 GenRank 상위 20위에 없음' : 'GenRank 순위를 다 읽지 못했어요'}${slug ? html` <a href="${genrankBrand(slug)}" target="_blank" rel="noopener noreferrer" aria-label="GenRank에서 ${name} 보기">GenRank${icon.out}</a>` : null}`;
  }
  const about = place.name === name ? '' : `${place.name} `;
  return html`${place.category} <strong class="num">${about}${place.rank}위</strong> ${place.slug ? genrankSource(genrankBrand(place.slug), 'GenRank', place.week, place.name) : null}`;
};

/** What each name comes to, and the next thing to do about it. */
const ORDER: Tone[] = ['same', 'brand', 'clear'];
const byTone = (answer: CheckedAnswer) => distinct(answer.mentions).sort((a, b) => ORDER.indexOf(toneOf(a)) - ORDER.indexOf(toneOf(b)));
const pageOf = ({ name, match }: Mention, origin: string) => `${origin}${match.slug ? `/brand/${encodeURIComponent(match.slug)}` : `/?q=${encodeURIComponent(name)}`}`;

/** One row a name: the product, one line about its notice and one pill. The proof and the next step open under it. */
function rows({ answer, noticesAt, origin }: Checked): Raw {
  return html`<div class="tx-list">${byTone(answer).map((mention) => {
    const { name, match } = mention;
    const notice = match.sameProduct[0] ?? match.notices[0] ?? match.elsewhere[0];
    const labels = labelsOf(match);
    return txRow({
      icon: goodsIcon(notice),
      title: name,
      note: noteOf(match),
      pill: labels.slice(0, 1).map(pill)[0] as Raw,
      detail: html`${excerpt(answer, mention)}
        <p class="inks">${labels.map(ink)}</p>
        ${notice ? html`<p><a href="/recall/${notice.id}">${dotted(notice.published_date)} ${notice.product_name}</a> <a class="record-link" href="${notice.official_url}" target="_blank" rel="noopener">${agencyOf(notice)} 원문${icon.out}</a></p>` : null}
        <p class="tx-rank">${rankOf(mention, answer.ranksComplete)}</p>
        ${match.sameProduct.length || !notice ? null : html`<p class="aside">일부 공표는 모델 번호만 적어요. 라벨 번호를 한 번 대조하세요.</p>`}
        <div class="tx-actions">
          <a class="chip" href="${notice ? `/recall/${notice.id}#check-title` : `/?q=${encodeURIComponent(name)}`}">라벨 번호 대조하기</a>
          <button class="chip" type="button" data-copy-text="${tradeText(name, match, noticesAt)} ${pageOf(mention, origin)}"><span data-label>중고거래 확인용 복사</span></button>
        </div>`,
    });
  })}</div>`;
}

const counted = (answer: CheckedAnswer) => {
  const tones = distinct(answer.mentions).map(toneOf);
  const count = (tone: Tone) => tones.filter((each) => each === tone).length;
  return { same: count('same'), brand: count('brand') };
};

/** Up to two sentences for the front of the envelope: the worst finding of each kind, the name AI ranks highest first. */
function struck(answer: CheckedAnswer): Mention[] {
  const sorted = byTone(answer);
  const first = (tone: Tone) => sorted.filter((mention) => toneOf(mention) === tone).sort((a, b) => (a.place?.rank ?? 999) - (b.place?.rank ?? 999))[0];
  const found = [first('same'), first('brand')].filter((mention) => mention !== undefined);
  return found.length ? found : sorted.slice(0, 1);
}

/** The names in this answer as an address, so that whoever gets the link sees the same envelope. */
const boxCode = (answer: CheckedAnswer) => encodeBox(byTone(answer).map(({ name, match }) => ({ brand: name, model: '', recall: match.sameProduct[0]?.id ?? '' })));

/** Beside each stamp: what this week changed, and the GenRank pages the sentence and the rank were read from. */
function origins(mention: Mention, source: AnswerSource | null): Raw | null {
  const { place, slug } = mention;
  const week = place?.week ?? source?.week ?? null;
  const brand = place?.slug ?? slug;
  const links: [string, string, string][] = [
    ...(brand ? [[genrankBrand(brand), 'GenRank 브랜드 원문', place?.name ?? mention.name] as [string, string, string]] : []),
    ...(source ? [[genrankQuestion(source.preset.question), 'GenRank 질문 원문', source.asked] as [string, string, string]] : []),
    ...(place ? [[genrankCategory(place.key), 'GenRank 카테고리 원문', place.category] as [string, string, string]] : []),
  ];
  if (!links.length) return null;
  const { rank, moved, notice } = changeOf(mention, weekBefore(week ?? latestWeek.week_start));
  return html`<div class="origin">
        <p class="this-week"><b>이번 주</b> ${rank ? `${place?.name === mention.name ? '' : `${place?.name} `}${rank}${moved ? `, ${moved}` : ''} · ` : ''}${notice}</p>
        <p class="origin-links">${links.map(([href, words, about]) => html`<a href="${href}" target="_blank" rel="noopener noreferrer" aria-label="${words}, ${about}">${words}${icon.out}</a>`)}</p>
        ${week ? html`<p class="origin-week">GenRank API 응답 출처(${weekLabel(week).slice(0, 8)})</p>` : null}
      </div>`;
}

/** The result: an envelope with the answer's own sentences, each stamped with what the government record says. */
export function checkedSheet(checked: Checked, heading = ''): Raw {
  const { answer, source, origin } = checked;
  const { same, brand } = counted(answer);
  const names = byTone(answer);
  if (!names.length) {
    return html`<div class="checked">${emptyState('제품이나 브랜드 이름을 찾지 못했어요', '이름이 적힌 문장까지 함께 붙여넣거나, 라벨에 적힌 번호로 찾아보세요.', html`
      <a class="button button-ink" href="/#number" data-open="number">모델·바코드로 대조하기</a>
      <a class="button button-line" href="/check?preset=${ANSWER_PRESETS[0].id}" data-preset="${ANSWER_PRESETS[0].id}">실제 답변으로 해 보기</a>`)}</div>`;
  }
  const other = heading && source ? ANSWER_PRESETS.find(({ id }) => id !== source.preset.id) : null;
  const code = boxCode(answer);
  const address = `/box?b=${code}`;
  return html`<div class="checked">
    ${flap}
    <div class="card-head">
      <h2>${heading || (same ? `제품 일치 ${same}건이 있어요` : brand ? '같은 브랜드 공표가 있어요' : '이 표에서 공표를 못 찾았어요')}</h2>
      ${source ? genrankSource(genrankQuestion(source.preset.question), '출처: GenRank.com 원문', source.week) : null}
    </div>
    ${source ? html`<p class="card-meta">${source.surface} · "${source.asked}"</p>` : null}
    <ol class="struck">${struck(answer).map((mention) => html`<li>
      <blockquote class="quote">${sentence(answer, mention)}</blockquote>
      ${stamp(mention.match)}
      ${origins(mention, source)}
    </li>`)}</ol>
    ${heading ? folded(`답변 속 제품 ${names.length}개 모두 보기`, rows(checked), { kind: 'drawer all-names' }) : rows(checked)}
    ${folded('답변 전문 보기', stampedLines(answer), { kind: 'drawer whole-answer' })}
    <p class="aside">${same + brand ? '이름이 같아도 공표된 제조번호만 대상이에요.' : '공표를 찾지 못했다는 뜻이지 안전 보증은 아니에요.'}</p>
    ${sendRow(code, origin)}
    <p class="fine">받은 사람도 <a href="${address}">같은 봉투</a>를 봐요. 주소에는 제품 이름만 담겨요. <a href="${origin.replace(/^https?/, 'webcal')}/box.ics?b=${code}">캘린더 앱으로 구독</a></p>
    ${other ? html`<div class="card-foot"><a class="chip" href="/check?preset=${other.id}" data-preset="${other.id}">${other.say}</a></div>` : null}
  </div>`;
}

const legend = html`<h2>이렇게 표시해요</h2>
  <ul class="legend">
    <li>${ink({ tone: 'same', text: '일치 1건' })}<p>답변에 나온 제품 이름이 공표에 있어요. 제조번호를 대조하세요.</p></li>
    <li>${ink({ tone: 'brand', text: '다른 제품 1건' })}<p>브랜드는 같지만 공표는 다른 제품에 나왔어요.</p></li>
    <li>${ink({ tone: 'clear', text: '공표 없음' })}<p>2024년 이후 공표에서 찾지 못했어요. 안전 보증은 아니에요.</p></li>
  </ul>`;

/** app.js puts new results in this card, so it is on the page even when there is nothing to show yet. */
export const resultCard = (body: Raw | null, hidden = false): Raw => html`<section class="card result" aria-label="AI 답변 대조 결과" data-check-result aria-live="polite"${hidden ? new Raw(' hidden') : null}>${body ?? legend}</section>`;

/** A plain form that also works without script; with it, the answer appears on the same page. */
export const pasteForm = (text = '') => html`
  <form action="/check" method="post" data-check-form>
    <label class="visually-hidden" for="answer">내가 받은 AI 답변 붙여넣기</label>
    <textarea id="answer" name="text" rows="2" maxlength="${MOST_TEXT}" required minlength="2" placeholder="AI가 추천한 글을 그대로 붙여넣으세요">${text}</textarea>
    <button class="button button-ink" type="submit">${text ? '다시 대조하기' : '정부 공표와 대조하기'}</button>
    <div class="chips">
      <a class="chip" href="/check?preset=${ANSWER_PRESETS[0].id}" data-preset="${ANSWER_PRESETS[0].id}">${ANSWER_PRESETS[0].say}</a>
      <a class="chip" href="/recall/kats-10021263?model=A1642">Anker <span class="code">A1642</span> 확인</a>
    </div>
    <p class="fine">붙여넣은 글은 서버에 저장하지 않아요</p>
  </form>`;

export const checkPage = (options: { notices: number; checked: Checked | null; text: string; problem: string | null }): Raw => html`
<section class="hero"><h1>AI 답변을 정부 공표와 대조하세요</h1><p class="hero-meta">정부 공표 ${options.notices.toLocaleString('ko-KR')}건 · ChatGPT, Claude, Gemini, 네이버 AI 답변</p></section>
<section class="card" aria-label="AI 답변 붙여넣기">${pasteForm(options.text)}</section>
${resultCard(options.problem ? html`<div class="notice" role="status"><strong>${options.problem}</strong></div>` : options.checked ? checkedSheet(options.checked) : null)}`;
