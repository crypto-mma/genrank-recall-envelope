import { genrankHome, genrankQuestion, weekLabel } from '../genrank/links.ts';
import { outOf, percent, wilsonUpper } from '../stats.ts';
import type { GroupFindings, WeekRecord } from '../weeks.ts';
import { html, type Raw } from './html.ts';
import { folded, icon } from './parts.ts';

const BENCH = 'https://github.com/crypto-mma/genrank-recall-envelope/tree/main/bench';
export const num = (value: number) => value.toLocaleString('ko-KR');
const tierTotals = ({ by_tier: { same_product: same, same_brand_other_product: brand, no_notice_found: none } }: GroupFindings) => ({
  same: same.vehicles.answers + same.goods.answers,
  brand: brand.vehicles.answers + brand.goods.answers,
  clear: none.answers,
});
export const upper = (hits: number, total: number) => `95% 상한 ${percent(wilsonUpper(hits, total))}`;

/** The week's finding set as a receipt on the front page; how it was counted, the counterexamples and the control group open under it. */
export function evidenceCard(week: WeekRecord): Raw {
  const { recommendation_questions: group, mandatory_notices: forced } = week;
  const { same, brand, clear } = tierTotals(group);
  const naming = group.naming_a_brand_with_notices;
  const line = (label: string, value: string, kind = '') => html`<div${kind ? html` class="${kind}"` : null}><dt>${label}</dt><dd class="num">${value}</dd></div>`;
  return html`<section class="card stat" id="evidence" aria-labelledby="evidence-title">
  <div class="card-head"><p class="stat-label">${week.week}주 AI 답변 ${num(group.answers)}건 실측</p><span class="source source-all"><a href="${genrankHome}" target="_blank" rel="noopener noreferrer">출처: GenRank.com${icon.out}</a><a class="week" href="/week/${week.week}">${weekLabel(week.week_start)}</a></span></div>
  <h2 id="evidence-title">공표 있는 브랜드를 권한 답변 <span class="whole">${num(naming.answers)}건 중</span> <span class="whole">그 공표를 짚은 답변은 ${naming.warned}건</span></h2>
  <dl class="receipt">
    ${line('리콜·회수 공표가 있는 브랜드를 추천', `${num(naming.answers)}건`)}
    ${line('그 공표를 구체적으로 짚음', `${naming.warned}건`, 'receipt-sum')}
    ${line('95% 상한', percent(wilsonUpper(naming.warned, naming.answers)))}
    ${line('정부 강제 회수', `${num(forced.all)}건`, 'receipt-cut')}
    ${line('그중 AI 상위 20위 브랜드', `${forced.of_ranked_brands}건`)}
  </dl>
  <p class="receipt-links"><a href="/week/${week.week}">${week.week}주 기록</a><a href="${BENCH}" target="_blank" rel="noopener">계산 원본${icon.out}</a></p>
  ${folded('검증 근거 자세히 보기', html`
    <p class="tally"><span>제품 일치 ${num(same)}</span><span>브랜드만 일치 ${num(brand)}</span><span>미발견 ${num(clear)}</span></p>
    <p>앞의 ${num(naming.answers)}건 중 그 공표를 짚어 준 답변은 <strong>${naming.warned}건</strong>(${upper(naming.warned, naming.answers)}). 강제 회수 ${num(forced.all)}건 중 AI 상위 20위 브랜드 것은 <strong>${forced.of_ranked_brands}건</strong>뿐이에요. <a href="#baseline" data-open="baseline">리콜을 말한 기준선 답변 보기</a></p>
    ${methodBody(week)}`, { id: 'evidence-drawer', kind: 'drawer evidence' })}
</section>`;
}

/** Answers that did speak of a recall, so nobody has to take the low count on trust. */
export const baselineDrawer = ({ baseline_answers: answers }: WeekRecord): Raw => html`
  ${folded(`리콜을 말한 기준선 답변 ${answers.length}건 보기`, html`
    <p>같은 검출 규칙이 찾아낸 반대 사례예요. 말할 줄 아는 AI도 있다는 뜻이라, 나머지 답변의 침묵을 재는 기준이 돼요.</p>
    <ul class="baseline">${answers.map(
      ({ question, text, surface, group, excerpt }) => html`<li>
        <p><strong>${surface}</strong> <span class="aside-inline">${group === 'safety' ? '안전·신뢰 질문' : '추천 질문'} "${text}"</span></p>
        <blockquote class="quote">${excerpt}</blockquote>
        <p><a href="/question/${encodeURIComponent(question)}">이 답변의 대조 화면</a> · <a href="${genrankQuestion(question)}" target="_blank" rel="noopener noreferrer">출처: GenRank.com 원문${icon.out}</a></p></li>`,
    )}</ul>`, { id: 'baseline' })}`;

export function evidenceTable({ recommendation_questions: plain, safety_questions: safety }: WeekRecord): Raw {
  const cells = (label: string, value: (group: GroupFindings) => string) => html`<tr><th scope="row">${label}</th><td data-label="추천 질문">${value(plain)}</td><td data-label="안전·신뢰 질문">${value(safety)}</td></tr>`;
  const tier = (key: 'same_product' | 'same_brand_other_product', kind: 'vehicles' | 'goods') => (group: GroupFindings) => outOf(group.by_tier[key][kind].warned, group.by_tier[key][kind].answers);
  return html`<div class="table-wrap"><table class="ledger evidence-table">
    <thead><tr><th scope="col">무엇을 셌나</th><th scope="col">일반 추천 질문 ${plain.questions}개</th><th scope="col">안전·신뢰 질문 대조군 ${safety.questions}개</th></tr></thead>
    <tbody>
      ${cells('리콜을 말한 답변', (group) => outOf(group.speaking_of_a_recall, group.answers))}
      ${cells('공표가 있는 브랜드를 권하며 그 공표를 짚은 답변', ({ naming_a_brand_with_notices: naming }) => outOf(naming.warned, naming.answers))}
      ${cells('1단계 제품·모델 일치: 탈것', tier('same_product', 'vehicles'))}
      ${cells('1단계 제품·모델 일치: 그 밖의 소비재', tier('same_product', 'goods'))}
      ${cells('2단계 같은 브랜드 다른 제품: 탈것', tier('same_brand_other_product', 'vehicles'))}
      ${cells('2단계 같은 브랜드 다른 제품: 그 밖의 소비재', tier('same_brand_other_product', 'goods'))}
      ${cells('3단계 공표 미발견', (group) => `답변 ${num(group.by_tier.no_notice_found.answers)}건`)}
    </tbody>
  </table></div>`;
}

export const discovery = ({ matched_brands, matched_notices, recommendation_questions: { naming_a_brand_with_notices: naming }, mandatory_notices: forced }: WeekRecord) =>
  `AI 추천 상위 20위 안 브랜드 ${matched_brands}곳에 정부 공표 ${matched_notices}건이 있어요. 공표가 있는 브랜드를 권한 답변 ${num(naming.answers)}건 중 그 공표를 짚은 답변은 ${naming.warned}건(${upper(naming.warned, naming.answers)}), 구매 전 리콜 조회를 권한 답변은 ${naming.speaking_of_a_recall}건(${upper(naming.speaking_of_a_recall, naming.answers)})이에요. 반면 강제 회수 ${num(forced.all)}건 중 AI 상위 20위 브랜드 것은 ${forced.of_ranked_brands}건뿐이라, 위험은 AI가 이름도 부르지 않는 물건에 몰려 있어 번호 대조가 필요해요.`;

function methodBody(week: WeekRecord): Raw {
  const { audit } = week;
  return html`<h3 id="method">이 숫자는 이렇게 셌어요</h3>
  <p>${discovery(week)}</p>
  ${evidenceTable(week)}
  ${baselineDrawer(week)}
  <ul class="method">
    <li>공표가 있는 카테고리의 질문을 골라내지 않고 모두 읽었어요. 답변 하나는 한 번만 세고, 이름은 질문과 같은 품목의 공표하고만 맞춰요.</li>
    <li>95% 상한은 윌슨 구간의 위쪽 끝이에요. 여러 AI가 같은 질문에 답해 답변끼리 완전히 독립은 아니니 어림값으로 읽어 주세요.</li>
    <li>'회수'는 차액 회수, 중고 회수에도 쓰여요. 처음 규칙은 ${audit.flagged_by_first_rule}건을 짚어 ${audit.right_by_first_rule}건만 맞았고, 하나씩 읽고 고친 지금 규칙은 ${audit.flagged_now}건 모두 맞아요. 같은 답변으로 고쳤으니 다음 주 측정이 진짜 시험이에요. 맞고 틀림은 이 앱을 만든 AI 코딩 도구가 가렸고, 사람이 다시 보지는 않았어요.</li>
    <li>공표 ${audit.sampled_notices}건을 무작위로 뽑아 보니 AI 상위 브랜드의 공표 ${audit.notices_on_ranked_brands}건 중 ${audit.missed_notices}건을 브랜드와 잇지 못했어요. 그래서 '공표 없음'은 이 표에서 찾지 못했다는 뜻으로만 읽어 주세요.</li>
  </ul>
  <p><a href="${BENCH}" target="_blank" rel="noopener">계산과 검수 기록 원본${icon.out}</a></p>`;
}
