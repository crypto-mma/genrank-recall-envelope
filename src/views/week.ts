import { genrankCategory, genrankHome } from '../genrank/links.ts';
import { outOf } from '../stats.ts';
import { weekBefore, WEEKS, type WeekRecord } from '../weeks.ts';
import { baselineDrawer, discovery, evidenceTable, num } from './evidence.ts';
import { html, type Raw } from './html.ts';
import { disclaimer, dotted, folded, genrankBrandSource, genrankSource, icon, pills } from './parts.ts';

const change = (now: number, before: number | undefined) => {
  if (before === undefined) return '첫 기록';
  const by = now - before;
  return by === 0 ? '지난주와 같음' : `지난주보다 ${num(Math.abs(by))} ${by > 0 ? '늘었음' : '줄었음'}`;
};

const moved = (rank: number, previous: number | null) =>
  previous === null ? '새로 들어옴' : previous === rank ? '그대로' : `${Math.abs(previous - rank)}칸 ${previous > rank ? '올라감' : '내려감'}`;

export const weekMeta = (week: WeekRecord) => ({
  title: `${week.week}주 AI 추천과 정부 공표 대조 기록 | 리콜 봉투`,
  description: `${dotted(week.week_start)} 주에 AI가 추천한 브랜드 ${week.matched_brands}곳의 정부 공표 ${num(week.matched_notices)}건, 새로 올라온 공표 ${week.new_notices.count}건, 순위가 바뀐 제품을 지난주와 견줘 봐요.`,
});

/** One recorded week beside the week before it. Ranks carry GenRank's own previous rank, so they move from the first record on. */
export function weekPage(week: WeekRecord, weeks: WeekRecord[] = WEEKS): Raw {
  const before = weekBefore(week, weeks);
  const [group, old] = [week.recommendation_questions, before?.recommendation_questions];
  const naming = group.naming_a_brand_with_notices;
  const rows: [string, string, string][] = [
    ['공표가 있는 AI 추천 브랜드', `${week.matched_brands}곳`, change(week.matched_brands, before?.matched_brands)],
    ['그 브랜드들의 정부 공표', `${num(week.matched_notices)}건`, change(week.matched_notices, before?.matched_notices)],
    ['리콜을 말한 추천 답변', outOf(group.speaking_of_a_recall, group.answers), change(group.speaking_of_a_recall, old?.speaking_of_a_recall)],
    ['그 브랜드의 공표를 짚은 답변', outOf(naming.warned, naming.answers), change(naming.warned, old?.naming_a_brand_with_notices.warned)],
    ['강제 회수 중 AI 상위 20위 브랜드 것', `${num(week.mandatory_notices.all)}건 중 ${week.mandatory_notices.of_ranked_brands}건`, change(week.mandatory_notices.of_ranked_brands, before?.mandatory_notices.of_ranked_brands)],
  ];
  const after = weeks[weeks.indexOf(week) + 1];
  return html`
<section class="card">
  <p class="crumb"><a href="/">대조하기</a> / 주간 기록</p>
  <h1>${week.week}주 대조 기록</h1>
  <p class="lede">${discovery(week)}</p>
  <p class="card-meta">${genrankSource(genrankHome, '출처: GenRank.com', week.week_start)}</p>
  ${disclaimer()}
</section>
<section class="card" aria-labelledby="change-title">
  <h2 id="change-title">지난주와 견주면</h2>
  ${before ? null : html`<p>이 사이트가 남긴 첫 주간 기록이에요. 다음 기록부터 이 칸에 늘고 준 수가 나와요. 아래 순위 변동은 GenRank가 잰 지난주(${dotted(week.previous_week ?? '')})와 견준 값이에요.</p>`}
  <div class="table-wrap"><table class="ledger changes">
    <thead><tr><th scope="col">무엇을 셌나</th><th scope="col">${week.week}주</th><th scope="col">${before ? `${before.week}주와 견주면` : '변화'}</th></tr></thead>
    <tbody>${rows.map(([label, value, delta]) => html`<tr><th scope="row">${label}</th><td class="num" data-label="${week.week}주">${value}</td><td data-label="변화">${delta}</td></tr>`)}</tbody>
  </table></div>
  <nav class="pager" aria-label="주간 이동">
    ${before ? html`<a class="button button-line" href="/week/${before.week}">${before.week}주</a>` : null}
    <a class="button button-line" href="/week/rss.xml">RSS로 받아 보기</a>
    ${after ? html`<a class="button button-line" href="/week/${after.week}">${after.week}주</a>` : null}
  </nav>
</section>
<section class="card" aria-labelledby="fresh-title">
  <h2 id="fresh-title">새로 올라온 공표 ${week.new_notices.count}건</h2>
  <p>${dotted(week.new_notices.from)}부터 ${dotted(week.new_notices.to)}까지예요. 이 가운데 AI 추천 상위 브랜드의 것은 ${week.new_notices.of_ranked_brands.length}건이에요.</p>
  <ul class="gov-notices">${week.new_notices.of_ranked_brands.map(({ id, product, date }) => html`<li><time datetime="${date}">${dotted(date)}</time> <a href="/recall/${id}">${product}</a></li>`)}</ul>
</section>
<section class="card" aria-labelledby="moved-title">
  <h2 id="moved-title">AI 추천 순위와 정부 공표</h2>
  ${week.categories.map(({ key, name, rows: ranked }) => html`
  <h3>${name}</h3>
  <div class="table-wrap"><table class="ledger ranked">
    <thead><tr><th scope="col">이번 주</th><th scope="col">제품·브랜드</th><th scope="col">정부 공표</th><th scope="col">지난주 대비</th><th scope="col">출처·측정 주</th></tr></thead>
    <tbody>${ranked.slice(0, 5).map((row) => html`<tr>
      <td class="num rank" data-label="이번 주">${row.rank}위</td>
      <th scope="row">${row.name}</th>
      <td class="cell-notice" data-label="정부 공표">${pills(row.labels.slice(0, 1))}</td>
      <td class="whole cell-moved" data-label="지난주 대비">${moved(row.rank, row.previous_rank)}</td>
      <td data-label="출처">${genrankBrandSource(row.slug, row.name, week.week_start)}</td></tr>`)}</tbody>
  </table></div>
  <p class="table-more"><a href="/category/${key}">지금 순위 20위까지 보기</a> · <a href="${genrankCategory(key)}" target="_blank" rel="noopener">GenRank ${name}${icon.out}</a></p>`)}
</section>
<section class="card" aria-labelledby="count-title">
  <h2 id="count-title">세부 기록</h2>
  ${folded('질문 종류와 일치 단계로 나눈 표', evidenceTable(week))}
  ${baselineDrawer(week)}
</section>`;
}
