import type { CheckedAnswer, Mention } from '../answer-check.ts';
import { MOST_TEXT } from '../answer-check.ts';
import { genrankBrand, genrankQuestion } from '../genrank/links.ts';
import type { AnswerPreset } from '../presets.ts';
import { ANSWER_PRESETS } from '../presets.ts';
import { html, type Raw } from './html.ts';
import { dotted, familyText, genrankSource, icon, ink, labelsOf, shareRow, shorten, stamp, tradeText, type Tone } from './parts.ts';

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

/** The answer's own words, each named product underlined, with the stamp beside the line that names it first. */
export function stampedLines(answer: CheckedAnswer, only: 'all' | 'named'): Raw {
  const shown = new Set<Mention>();
  const kept = new Set(distinct(answer.mentions));
  const rows = answer.lines.map((line, row) => {
    const spans = answer.spans.filter((span) => span.line === row);
    const fresh = [...new Set(spans.map((span) => answer.mentions[span.mention] as Mention))].filter((mention) => kept.has(mention) && !shown.has(mention));
    for (const mention of fresh) shown.add(mention);
    if (only === 'named' && !fresh.length) return null;
    // Beside the bare name, a little of what the answer goes on to say about it.
    const about = only === 'named' && line.length < 60 ? answer.lines.slice(row + 1, row + 3).filter((_, at) => !answer.spans.some((span) => span.line === row + 1 + at)).sort((a, b) => b.length - a.length)[0] : undefined;
    let at = 0;
    const parts = spans.map((span) => {
      const before = line.slice(at, span.start);
      at = span.end;
      return html`${plain(before)}<span class="named named-${toneOf(answer.mentions[span.mention] as Mention)}">${plain(line.slice(span.start, span.end))}</span>`;
    });
    return html`<li>
      <p>${parts}${plain(line.slice(at))}</p>
      ${about ? html`<p class="said-next">${shorten(plain(about).replace(/^·\s*/, ''), 62)}</p>` : null}
      ${fresh.length ? html`<p class="line-stamps">${fresh.map((mention) => html`<span class="line-stamp">${fresh.length > 1 ? html`<span class="stamp-for">${mention.name}</span>` : null}${labelsOf(mention.match).slice(0, 1).map(ink)}</span>`)}</p>` : null}
    </li>`;
  });
  return html`<ol class="stamped quote">${rows}</ol>`;
}

const rankOf = ({ place, slug, name }: Mention, complete: boolean) => {
  if (!place) {
    return html`${complete ? '이번 주 GenRank 상위 20위에 없음' : 'GenRank 순위를 다 읽지 못했어요'}${slug ? html` <a href="${genrankBrand(slug)}" target="_blank" rel="noopener" aria-label="GenRank에서 ${name} 보기">GenRank${icon.out}</a>` : null}`;
  }
  const about = place.name === name ? '' : `${place.name} `;
  return html`${place.category} <strong class="num">${about}${place.rank}위</strong> ${place.slug ? genrankSource(genrankBrand(place.slug), 'GenRank', place.week, place.name) : null}`;
};

/** What each name comes to, and the next thing to do about it. */
const ORDER: Tone[] = ['same', 'brand', 'clear'];
const byTone = (answer: CheckedAnswer) => distinct(answer.mentions).sort((a, b) => ORDER.indexOf(toneOf(a)) - ORDER.indexOf(toneOf(b)));
const pageOf = ({ name, match }: Mention, origin: string) => `${origin}${match.slug ? `/brand/${encodeURIComponent(match.slug)}` : `/?q=${encodeURIComponent(name)}`}`;

function verdicts({ answer, noticesAt, origin }: Checked): Raw {
  return html`<ul class="verdicts">${byTone(answer).map((mention) => {
    const { match } = mention;
    const notice = match.sameProduct[0] ?? match.notices[0] ?? match.elsewhere[0];
    return html`<li>
      <p class="verdict-name"><strong>${mention.name}</strong> <span class="inks">${labelsOf(match).map(ink)}</span></p>
      ${notice ? html`<p class="verdict-next"><a href="/recall/${notice.id}">${dotted(notice.published_date)} ${notice.product_name}</a>${match.sameProduct.length ? ' 공표에서 내 번호 대조하기' : ' 공표 보기'}</p>` : null}
      <p class="verdict-rank">${rankOf(mention, answer.ranksComplete)}</p>
      <button class="text-button" type="button" data-copy-text="${tradeText(mention.name, match, noticesAt)} ${pageOf(mention, origin)}"><span data-label>중고거래 확인용 복사</span></button>
    </li>`;
  })}</ul>`;
}

const counted = (answer: CheckedAnswer) => {
  const tones = distinct(answer.mentions).map(toneOf);
  const count = (tone: Tone) => tones.filter((each) => each === tone).length;
  return { same: count('same'), brand: count('brand'), clear: count('clear') };
};

export const sourceLine = (source: AnswerSource) =>
  html`<p class="answer-from">${source.surface}의 실제 답변. 질문 "${source.asked}" ${genrankSource(genrankQuestion(source.preset.question), 'GenRank.com 원문', source.week)}</p>`;

/** The whole result: stamped text first, then one line per name. Also sent as HTML to the page that asked. */
export function checkedSheet(checked: Checked): Raw {
  const { answer, source, origin } = checked;
  const { same, brand, clear } = counted(answer);
  const [first] = byTone(answer);
  if (!first) {
    return html`<div class="checked"><h2>제품이나 브랜드 이름을 찾지 못했어요</h2>
      <p>이름이 적힌 문장까지 함께 붙여넣어 주세요. 라벨 번호가 있다면 <a href="/#number">번호로 바로 대조</a>할 수 있어요.</p></div>`;
  }
  return html`<div class="checked">
    <div class="sheet-head">
      <div><h2>${same ? `정부 공표에 있는 제품 이름이 ${same}개 있어요` : brand ? '같은 이름의 공표는 없고, 같은 브랜드의 공표는 있어요' : '이 표에서는 공표를 찾지 못했어요'}</h2>
      <p class="tally"><span class="tone-same">제품 일치 ${same}</span><span class="tone-brand">브랜드만 일치 ${brand}</span><span class="tone-clear">미발견 ${clear}</span></p></div>
      ${same ? stamp('same', '제품·모델', `일치 ${same}`) : brand ? stamp('brand', '브랜드만', `일치 ${brand}`) : stamp('clear', '이 표에서', '미발견')}
    </div>
    ${source ? sourceLine(source) : null}
    ${stampedLines(answer, 'named')}
    <h3>이름마다 확인할 것</h3>
    ${verdicts(checked)}
    ${same + brand ? html`<p class="aside">이름이 같아도 공표된 제조번호만 대상이에요. 일부 공표는 모델 번호만 적으니, '다른 제품'으로 나와도 라벨 번호를 한 번 대조하세요.</p>` : html`<p class="aside">공표를 찾지 못했다는 뜻이지 안전하다는 보증은 아니에요.</p>`}
    <details class="drawer whole-answer"><summary>답변 전문에 찍은 도장 보기</summary>${stampedLines(answer, 'all')}</details>
    ${shareRow({ url: pageOf(first, origin), share: familyText(first.name) })}
  </div>`;
}

/** The result as it stands on the front page: only the lines that name something. */
export function previewCard(checked: Checked & { source: AnswerSource }): Raw {
  const { answer, source } = checked;
  const { same } = counted(answer);
  return html`<article class="preview">
    <h2>AI 답변에 도장을 찍으면</h2>
    ${same ? stamp('same', '제품·모델', `일치 ${same}`) : null}
    ${sourceLine(source)}
    ${stampedLines(answer, 'named')}
    <p class="aside">이름이 나온 문장만 옮겼어요. <a href="/check?preset=${source.preset.id}">답변 전체와 이름별 결과 보기</a></p>
  </article>`;
}

/** A plain form that also works without script; with it, the answer appears on the same page. */
export const pasteForm = (notices: number, text = '') => html`
  <form class="envelope" action="/check" method="post" data-check-form>
    <svg class="flap" viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0 300 66 600 0" vector-effect="non-scaling-stroke"/></svg>
    <p class="seal"><span>정부 공표</span><strong>${notices.toLocaleString('ko-KR')}건</strong></p>
    <label for="answer">내가 받은 AI 답변 붙여넣기</label>
    <textarea id="answer" name="text" rows="4" maxlength="${MOST_TEXT}" required minlength="2" placeholder="ChatGPT, Claude, Gemini, 네이버 AI가 추천한 글을 그대로 붙여넣으세요">${text}</textarea>
    <button class="button button-ink" type="submit">${text ? '다시 대조하기' : '정부 공표와 대조하기'}</button>
    <div class="try"><span>실제 답변으로 해 보기</span>${ANSWER_PRESETS.map(({ id, say }) => html`<a class="button button-line" href="/check?preset=${id}" data-preset="${id}">${say}</a>`)}</div>
    <p class="envelope-note">붙여넣은 문장은 서버에 저장하지 않아요. 이름만 GenRank에서 찾아요.</p>
  </form>`;

export const checkPage = (options: { notices: number; checked: Checked | null; text: string; problem: string | null }): Raw => html`
<section class="desk">
  <div class="desk-top"><h1>AI 답변 속 제품, 정부 공표와 문장마다 대조하기</h1></div>
  <div class="desk-search">${pasteForm(options.notices, options.text)}</div>
  <div class="desk-side" data-check-result aria-live="polite">${options.problem ? html`<div class="notice" role="status"><strong>${options.problem}</strong></div>` : null}${
    options.checked ? checkedSheet(options.checked) : options.problem ? null : html`<h2>이렇게 표시해요</h2>
    <ul class="legend">
      <li>${ink({ tone: 'same', text: '이 제품·모델 일치 1건' })}<p>답변에 나온 제품 이름이 공표에 그대로 있어요. 제조번호를 대조하세요.</p></li>
      <li>${ink({ tone: 'brand', text: '같은 브랜드 다른 제품 1건 (하이체어)' })}<p>브랜드는 같지만 공표는 다른 제품에 나왔어요.</p></li>
      <li>${ink({ tone: 'clear', text: '이 표에서 공표 미발견' })}<p>2024년 이후 공표에서 찾지 못했어요. 안전 보증은 아니에요.</p></li>
    </ul>`
  }</div>
</section>`;
