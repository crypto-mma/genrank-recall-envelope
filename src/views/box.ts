import type { Mention } from '../answer-check.ts';
import { encodeBox, type BoxLine } from '../box.ts';
import { genrankBrand } from '../genrank/links.ts';
import { weekLabel } from '../genrank/links.ts';
import type { Watch } from '../watch.ts';
import { html, type Raw } from './html.ts';
import { disclaimer, dotted, emptyState, flap, genrankSource, goodsIcon, icon, ink, labelsOf, noteOf, pill, sendRow, txRow, type Tone } from './parts.ts';

/** Products with real notices and real rank moves, for people who have nothing to put in yet. */
const SHOWN = encodeBox([['스토케', '요요3'], ['부가부', '버터플라이'], ['앤커', 'A1642'], ['BMW', 'X3'], ['테슬라', 'Model Y']].map(([brand = '', model = '']) => ({ brand, model, recall: '' })));

/** The box kept in this browser. app.js fills the list and the two addresses made from it. */
export const boxBody = (): Raw => html`
  <div data-box-empty>${emptyState('보관함이 비어 있어요', '집에 있는 제품을 하나 넣으면 매주 새 공표와 다시 대조해요.', html`
    <button class="button button-line" type="button" data-focus="box-brand">첫 제품 적기</button>
    <a class="button button-line" href="/box?b=${SHOWN}">제품 5개로 미리 보기</a>`, 'p')}</div>
  <ul class="kept" data-box></ul>
  <form class="box-form" data-box-form>
    <label class="visually-hidden" for="box-brand">브랜드</label>
    <input id="box-brand" name="brand" type="text" placeholder="브랜드" required minlength="2" autocomplete="off">
    <label class="visually-hidden" for="box-model">모델명</label>
    <input id="box-model" name="model" type="text" placeholder="모델명 (선택)" autocomplete="off">
    <button class="button button-ink" type="submit">보관함에 넣기</button>
  </form>
  <div class="actions box-links" data-box-links hidden>
    <a class="button button-line" data-box-share href="/box">${icon.share}가족과 볼 점검표 열기</a>
    <a class="button button-line" data-box-calendar href="/box.ics">${icon.calendar}매주 월요일 알림 받기</a>
    <a class="button button-line" data-box-feed href="/feed.xml">${icon.feed}주간 변동 RSS 구독</a>
    <a class="button button-line" data-box-card data-stamp-card download="recall-envelope.svg" href="/box">${icon.photo}<span data-label>도장 카드 저장</span></a>
  </div>
  <p class="fine">이 브라우저에만 저장하고, 열 때마다 새 공표와 다시 대조해요</p>`;

export const emptyBoxPage = (broken: boolean): Raw => html`
<section class="hero"><h1>우리 집 제품, 매주 새 공표와 대조하기</h1><p class="hero-meta">로그인도 서버 저장도 없이, 주소 하나로 가족과 함께 봐요</p></section>
${broken ? html`<div class="notice" role="status"><strong>점검표 주소가 중간에 잘렸어요</strong><p>보낸 사람에게 전체 주소를 다시 받거나, 아래에서 새로 만드세요.</p></div>` : null}
<section class="card" id="box" aria-labelledby="box-title"><h2 id="box-title">내 집 보관함</h2>${boxBody()}</section>
<section class="plain">${disclaimer()}</section>`;

/** What is known about a kept product, long for the opened row and short for its pill. */
function statusOf({ match, hit, kept }: BoxLine): { labels: { tone: Tone; text: string }[]; short: Raw; note: string | Raw } {
  if (hit) return { labels: [{ tone: 'same', text: '공표된 번호와 일치' }], short: html`<span class="ink ink-same">번호 일치</span>`, note: `${dotted(hit.published_date)} 공표 대상` };
  if (kept && !match.sameProduct.length) return { labels: [{ tone: 'brand', text: '공표가 나온 제품, 라벨 번호 확인 필요' }], short: html`<span class="ink ink-brand">번호 확인 필요</span>`, note: `${dotted(kept.published_date)} 공표가 나온 제품` };
  const labels = labelsOf(match);
  return { labels, short: pill(labels[0] as { tone: Tone; text: string }), note: noteOf(match) };
}

/** The week's changes, one line a product, changed ones marked in words. */
const weeklyEnvelope = ({ week, weekStart, since, until, changes, left }: Watch) => html`
<section class="card envelope" id="weekly" aria-labelledby="weekly-title">
  ${flap}
  <div class="card-head"><h2 id="weekly-title">${week}주 변동 봉투</h2><span class="week-meta">측정 주 ${weekLabel(weekStart)}</span></div>
  <p class="card-meta">${dotted(since)} 뒤에 나온 공표와 지난주 순위에 견줬어요. ${dotted(until)} 수집분까지예요.</p>
  <ul class="weekly">${changes.map(({ name, rank, moved, source, fresh, notice, changed }) => html`<li>
    <div><b>${name}</b>${changed ? html`<span class="moved">변동</span>` : null}</div>
    <p>${rank ? html`${source && source.name !== name ? `${source.name}, ` : ''}${rank}${moved ? ` · ${moved}` : ''}` : 'GenRank 상위 순위에 없음'}</p>
    <p>${fresh[0] ? html`<a href="/recall/${fresh[0].id}">${notice}</a>` : notice}</p>
    ${source ? genrankSource(source.href, 'GenRank 브랜드 원문', weekStart, source.name) : null}
  </li>`)}</ul>
  <p class="aside">${left ? `앞에 담은 ${changes.length}개만 매주 견줘요. ` : ''}GenRank의 새 측정 주나 새로 수집한 공표가 반영되면 이 봉투와 RSS가 함께 바뀌어요.</p>
</section>`;

export function boxPage(options: { lines: BoxLine[]; mentions: Mention[]; ranksComplete: boolean; code: string; collectedAt: string; origin: string; watch: Watch }): Raw {
  const { lines, mentions, ranksComplete, code, collectedAt, origin, watch } = options;
  const hits = lines.filter(({ hit }) => hit).length;
  const named = lines.filter(({ match, kept }) => kept || match.sameProduct.length).length;
  const url = `${origin}/box?b=${code}`;
  return html`
<section class="card envelope">
  ${flap}
  <p class="crumb"><a href="/">대조하기</a> / 집 점검표</p>
  <h1>${hits ? `제품 ${lines.length}개 중 ${hits}개가 공표된 번호와 일치해요` : named ? `제품 ${lines.length}개 중 ${named}개는 공표가 나온 제품이에요. 라벨 번호를 대조하세요` : `제품 ${lines.length}개에서 공표된 번호를 찾지 못했어요`}</h1>
  <p class="card-meta">정부 공표 ${dotted(collectedAt.slice(0, 10))} 수집 기준. 다시 열면 새로 대조해요.</p>
  <div class="tx-list">${lines.map((line, at) => {
    const { item, name, match, hit, kept } = line;
    const notice = hit ?? kept ?? match.sameProduct[0] ?? match.notices[0];
    const place = mentions[at]?.place;
    const { labels, short, note } = statusOf(line);
    return txRow({
      icon: goodsIcon(notice),
      title: name,
      note,
      pill: short,
      detail: html`<p class="inks">${labels.map(ink)}</p>
      ${notice ? html`<p><a href="/recall/${notice.id}${item.model ? `?model=${encodeURIComponent(item.model)}` : ''}">${dotted(notice.published_date)} ${notice.product_name}</a> 공표 보기</p>` : null}
      <p class="tx-rank">${
        place
          ? html`${place.category} <strong class="num">${place.name === name ? '' : `${place.name} `}${place.rank}위</strong> ${place.slug ? genrankSource(genrankBrand(place.slug), 'GenRank', place.week, place.name) : null}`
          : ranksComplete ? '이번 주 GenRank 상위 순위에 없음' : 'GenRank 순위를 다 읽지 못했어요. 새로고침하면 이어서 읽어요.'
      }</p>`,
    });
  })}</div>
  ${sendRow(code, origin)}
  <div class="actions">
    <button class="button button-line" type="button" data-share data-text="우리 집 제품 ${lines.length}개를 정부 공표와 대조한 점검표야. 빠진 게 있으면 알려 줘" data-url="${url}">${icon.share}<span data-label>공유하기</span></button>
    <a class="button button-line" href="/box">내 것도 대조하기</a>
  </div>
  <p class="aside">알림 파일에는 지금 결과가 담겨요. <a href="${origin.replace(/^https?/, 'webcal')}/box.ics?b=${code}">캘린더로 구독</a>하면 새로 대조한 결과로 바뀌어요. 이 주소를 아는 사람은 누구나 목록을 볼 수 있어요.</p>
  ${disclaimer()}
</section>
${weeklyEnvelope(watch)}`;
}
