import type { AuditRow, CategoryAudit } from '../audit.ts';
import { answersAbout, usableAnswers } from '../audit.ts';
import { outOf } from '../stats.ts';
import type { Result } from '../genrank/client.ts';
import { genrankBrand, genrankCategory, genrankQuestion } from '../genrank/links.ts';
import type { Answer, EntityOverviewResponse, QuestionResultsResponse, RankingRow } from '../genrank/types.ts';
import {
  countByType,
  recallWordsIn,
  type BrandEntry,
  type BrandMatch,
  type ModelCheck,
  type RecallIndex,
} from '../recalls/match.ts';
import { CATEGORY_LABEL, TYPE_LABEL, type RecallCategory, type RecallRecord } from '../recalls/types.ts';
import { answerBody } from './answer.ts';
import { html, Raw } from './html.ts';
import {
  agencyOf,
  disclaimer,
  dotted,
  familyText,
  genrankBrandSource,
  genrankNotice,
  genrankSource,
  holder,
  labelsOf,
  folded,
  goodsIcon,
  icon,
  ink,
  inks,
  inquiry,
  modelChecker,
  nextSteps,
  noteOf,
  noticeRow,
  pill,
  shorten,
  tradeText,
  typeTag,
  titleOf,
} from './parts.ts';

const typeSummary = (records: RecallRecord[]) => {
  const counts = countByType(records);
  return (['voluntary', 'mandatory', 'administrative'] as const)
    .filter((type) => counts[type])
    .map((type) => `${TYPE_LABEL[type]} ${counts[type]}`)
    .join(' · ');
};

export const verdictText = (check: ModelCheck, record: RecallRecord): Raw => {
  switch (check.verdict) {
    case 'exact':
      return html`<strong class="found">공표된 번호와 일치해요.</strong> ${check.matched}. 제조번호나 제조일 조건이 더 있는지 원문에서 확인하고, 맞으면 사용을 멈춘 뒤 문의하세요.`;
    case 'prefix':
      return html`<strong class="near">앞자리가 같아요.</strong> 공표에 적힌 번호: ${check.matched}. 라벨의 나머지 글자를 원문과 비교하세요.`;
    case 'too_short':
      return html`번호를 세 글자 이상 적어 주세요.`;
    case 'none':
      return record.all_lots
        ? html`<strong class="found">이 공표는 유통된 모든 제조번호가 대상이에요.</strong> 제품명이 같다면 원문을 확인하세요.`
        : html`<strong class="clear">이 공표의 목록에는 없는 번호예요.</strong> 제조 기간으로만 정한 대상도 있으니 원문도 확인하세요.`;
  }
};

export const brandHref = (match: BrandMatch, slug: string | null, id: string) =>
  `/brand/${encodeURIComponent(match.slug ?? slug ?? id)}`;

/** Several ranked rows can be one brand, so the number of brands is said first and the rows second, always both. */
export const brandCount = ({ rows, brands }: Pick<CategoryAudit, 'rows' | 'brands'>) =>
  brands.length ? `상위 ${rows.length}개 이름 중 정부 공표가 있는 브랜드는 ${brands.length}곳` : `상위 ${rows.length}개 이름에서 정부 공표를 찾지 못했어요`;

export function categoryPage(audit: CategoryAudit): Raw {
  const { name, key, rows, withNotices, withoutNotices, sameProduct, brands, weekStart } = audit;
  const source = genrankSource(genrankCategory(key), `GenRank ${name}`, weekStart);
  const others = withNotices.length - sameProduct.length;
  return html`
<section class="card">
  <p class="crumb"><a href="/">대조하기</a> / 카테고리</p>
  <h1>${name}: AI 추천 ${brandCount(audit)}</h1>
  <p class="lede">${
    brands.length
      ? html`${brands.slice(0, 6).join(', ')}${brands.length > 6 ? ` 외 ${brands.length - 6}곳` : ''}. 순위 ${rows.length}줄 가운데 ${withNotices.length}줄이 이 ${brands.length}곳의 이름이고, 공표에 <strong>제품 이름까지 있는 줄은 ${sameProduct.length}줄</strong>${others ? `, 나머지 ${others}줄은 같은 브랜드의 다른 제품이나 브랜드 이름이에요.` : '이에요.'}`
      : '2024년 이후 공표에서 이 이름들의 브랜드를 찾지 못했어요. 안전하다는 보증은 아니에요.'
  }</p>
  <dl class="versus">
    <div><dt>리콜을 말한 AI 답변</dt><dd><strong class="num">${audit.answersWithRecallWords}</strong><span>${outOf(audit.answersWithRecallWords, audit.answers)}</span></dd></div>
    <div><dt>브랜드 ${brands.length}곳의 정부 공표</dt><dd><strong class="num">${audit.notices}</strong><span>같은 공표는 한 번만 셌어요</span></dd></div>
  </dl>
  <p class="card-meta">${source}</p>
  ${audit.answersResult ? genrankNotice(audit.answersResult) : null}
  ${disclaimer()}
</section>
<section class="card" aria-labelledby="ranked-title">
  <h2 id="ranked-title">추천 순위대로 대조한 결과</h2>
  <p>빨간 표시는 공표에 그 제품 이름이 있을 때만 붙어요. 같은 브랜드의 다른 제품은 회색이에요.</p>
  <div class="table-wrap"><table class="ledger audit">
    <thead><tr><th scope="col">AI 추천</th><th scope="col">브랜드·제품</th><th scope="col">정부 공표</th><th scope="col">리콜 언급</th><th scope="col">출처·측정 주</th></tr></thead>
    <tbody>${rows.map((row) => auditRow(row, weekStart))}</tbody>
  </table></div>
</section>
${
  withoutNotices.length
    ? html`<section class="card" aria-labelledby="clear-title">
  <h2 id="clear-title">이 표에서 공표를 찾지 못한 같은 카테고리 브랜드</h2>
  <p>2024년 이후 공표와 이름을 맞춰 봐도 나오지 않은 곳이에요. 안전 보증이 아니라 비교를 시작할 목록이에요.</p>
  ${alternatives(withoutNotices, weekStart)}
</section>`
    : null
}
${
  audit.questions.length
    ? html`<section class="card" aria-labelledby="asked-title">
  <h2 id="asked-title">AI는 이 질문에 어떻게 답했나요</h2>
  <ul class="questions">${audit.questions.map((result) => {
    const warned = usableAnswers(result).filter((answer) => recallWordsIn(answer.response_text).length).length;
    return html`<li><a href="/question/${encodeURIComponent(result.question.slug)}">${result.question.text}</a>
      <span>답변 ${usableAnswers(result).length}건 중 리콜 언급 ${warned}건</span>
      ${genrankSource(genrankQuestion(result.question.slug), 'GenRank 질문', result.week_start)}</li>`;
  })}</ul>
</section>`
    : null
}`;
}

function auditRow({ rank, match, naming, warning }: AuditRow, week: string | null): Raw {
  const latest = match.sameProduct[0] ?? match.notices[0] ?? match.elsewhere[0];
  return html`<tr>
    <td class="num rank" data-label="AI 추천">${rank.rank}위</td>
    <th scope="row"><a href="${brandHref(match, rank.slug, rank.id)}">${rank.name}</a></th>
    <td class="cell-notice" data-label="정부 공표">${pill(labelsOf(match)[0] as Parameters<typeof pill>[0])}${latest ? html`<span class="aside">${match.sameProduct.length ? '최근 일치' : noteOf(match)} <a href="/recall/${latest.id}">${dotted(latest.published_date)} ${shorten(latest.product_name, 26)}</a></span>` : null}</td>
    <td class="num cell-said" data-label="AI 답변의 리콜 언급">${naming.length ? `${naming.length}건 중 ${warning.length}건` : '답변에 없음'}</td>
    <td data-label="출처">${genrankBrandSource(rank.slug, rank.name, week)}</td>
  </tr>`;
}

export const alternatives = (rows: AuditRow[], week: string | null) => html`
  <ul class="alternatives">${rows.slice(0, 6).map(
    ({ rank, match }) => html`<li>
      <a class="alt-name" href="${brandHref(match, rank.slug, rank.id)}">${rank.name}</a>
      <span class="ink ink-clear">이 표에서 찾지 못함</span>
      <span class="alt-rank"><span class="num">AI 추천 ${rank.rank}위</span> ${genrankBrandSource(rank.slug, rank.name, week)}</span></li>`,
  )}</ul>`;

export const otherBrands = (others: OtherBrands | null): Raw | null =>
  others?.rows.length
    ? html`<section class="card" aria-labelledby="others-title">
  <h2 id="others-title">${others.categoryName}에서 공표를 찾지 못한 브랜드</h2>
  <p>같은 카테고리에서 AI가 추천했고, 2024년 이후 공표와 이름을 맞춰 봐도 나오지 않은 곳이에요. 안전 보증은 아니에요.</p>
  ${alternatives(others.rows, others.week)}
</section>`
    : null;

/** Snapshot-only page for one of the seven notice kinds; needs nothing from GenRank. */
export function kindPage(category: RecallCategory, index: RecallIndex, pageNumber: number): Raw {
  const records = index.snapshot.records.filter((record) => record.category === category);
  const size = 30;
  const pages = Math.max(1, Math.ceil(records.length / size));
  const current = Math.min(Math.max(1, pageNumber), pages);
  return html`
<section class="card">
  <p class="crumb"><a href="/">대조하기</a> / 정부 공표</p>
  <h1>${CATEGORY_LABEL[category]} 정부 공표 ${records.length.toLocaleString('ko-KR')}건</h1>
  <p>${dotted(index.snapshot.from)}부터 ${dotted(index.snapshot.to)}까지예요. ${typeSummary(records)}.</p>
  ${disclaimer()}
</section>
<section class="card" aria-label="공표 목록">
  <ul class="records">${records.slice((current - 1) * size, current * size).map(noticeRow)}</ul>
  <nav class="pager" aria-label="쪽 이동">
    ${current > 1 ? html`<a class="button button-line" href="?page=${current - 1}">이전</a>` : null}
    <span class="num">${current} / ${pages}</span>
    ${current < pages ? html`<a class="button button-line" href="?page=${current + 1}">다음</a>` : null}
  </nav>
</section>`;
}

export interface OtherBrands {
  rows: AuditRow[];
  categoryName: string;
  week: string | null;
}

export interface RankedProduct {
  key: string;
  category: string;
  rank: RankingRow;
  match: BrandMatch;
  week: string | null;
}

export interface BrandView {
  label: string;
  slug: string;
  entry: BrandEntry | null;
  entity: Result<EntityOverviewResponse> | null;
  /** GenRank's rank of the brand itself in shopping categories. */
  homes: EntityOverviewResponse['categories'];
  /** Ranks of the brand's products, for brands GenRank does not rank by name. */
  products: RankedProduct[];
  /** Same-category brands with no notice, taken from the category where this brand ranks highest. */
  others: OtherBrands | null;
  week: string | null;
  model: string;
  hit: { record: RecallRecord; check: ModelCheck } | null;
  /** Public address of this page and the day the notices were collected, for the sentences people send on. */
  url: string;
  noticesAt: string;
}

export function brandPage(view: BrandView): Raw {
  const { label, slug, entry, entity, homes, products, others, week, model, hit, url, noticesAt } = view;
  const notices = entry?.notices ?? [];
  const mentions = entry?.mentions ?? [];
  const overview = entity?.ok ? entity.data : null;
  const lead = hit?.record ?? notices[0];
  const category = lead?.category ?? 'other';
  const example = notices.flatMap((record) => record.model_numbers).find((number) => /[A-Za-z]/.test(number) && number.length <= 18);
  return html`
<section class="card">
  <p class="crumb"><a href="/">대조하기</a> / 브랜드</p>
  <p class="flag">${hit?.check.verdict === 'exact' ? ink({ tone: 'same', text: '제품·모델 번호 일치' }) : notices.length ? ink({ tone: 'brand', text: '브랜드 공표' }) : ink({ tone: 'clear', text: '이 표에서 공표 미발견' })}</p>
  <h1>${label} 정부 공표 ${notices.length}건</h1>
  <p class="lede">${
    notices.length
      ? `${typeSummary(notices)}. 가장 최근 공표는 ${dotted(notices[0]?.published_date ?? '')}이에요. 대상은 아래에 적힌 모델과 제조번호뿐이에요.`
      : '2024년 이후 스냅샷에서 이 브랜드나 사업자 이름으로 나온 공표를 찾지 못했어요. 안전하다는 보증은 아니에요.'
  }</p>
  ${disclaimer()}
  ${entity ? genrankNotice(entity) : null}
  ${
    products.length || homes.length
      ? html`<ul class="ranks">${products.map(
          ({ key, category: name, rank, match, week: measured }) => html`<li><a href="/category/${key}">${name}</a> <strong class="num">AI 추천 ${rank.rank}위</strong> ${rank.name} ${inks(match)}${genrankBrandSource(rank.slug, rank.name, measured)}</li>`,
        )}${homes.filter(({ key }) => !products.some((product) => product.key === key)).slice(0, 4 - products.length).map(
          (ranked) => html`<li>${ranked.name_ko ?? ranked.key} <strong class="num">AI 추천 ${ranked.rank}위</strong>${genrankSource(genrankCategory(ranked.key), `GenRank ${ranked.name_ko ?? ranked.key}`, week)}</li>`,
        )}</ul>`
      : null
  }
  ${overview ? html`<p>${genrankSource(genrankBrand(overview.entity.slug ?? slug), `GenRank ${overview.entity.name}`, week)}</p>` : null}
</section>
${
  notices.length
    ? html`<section class="card" aria-labelledby="check-title">
  <h2 id="check-title">내 제품이 대상인지 확인하기</h2>
  ${modelChecker({
    action: `/brand/${encodeURIComponent(slug)}`,
    brand: label,
    value: model,
    example,
    result: model ? (hit ? html`${verdictText(hit.check, hit.record)} <a href="/recall/${hit.record.id}?model=${encodeURIComponent(model)}">해당 공표 보기</a>` : html`<strong class="clear">${label} 공표 ${notices.length}건의 목록에는 없는 번호예요.</strong> 제조 기간으로만 정한 대상도 있으니 원문도 확인하세요.`) : null,
  })}
</section>
<section class="card" aria-labelledby="list-title">
  <h2 id="list-title">공표 목록</h2>
  <ul class="records">${notices.slice(0, 40).map(noticeRow)}</ul>
  ${notices.length > 40 ? html`<p>최근 40건을 보여 드려요. 나머지 ${notices.length - 40}건도 모델명 대조에는 들어 있어요.</p>` : null}
</section>`
    : null
}
${nextSteps({
  keep: { brand: label, slug, model, category },
  send: {
    url: model ? `${url}?model=${encodeURIComponent(model)}` : url,
    share: familyText(label),
    trade: tradeText([label, model].filter(Boolean).join(' '), { sameProduct: hit?.check.verdict === 'exact' ? [hit.record] : [], notices, elsewhere: [], wholeBrand: !model }, noticesAt),
  },
  letter: lead ? inquiry(lead, model) : null,
})}
${
  mentions.length
    ? html`<section class="card" aria-labelledby="mention-title">
  <h2 id="mention-title">제품명에만 이름이 나온 공표 ${mentions.length}건</h2>
  <p>호환 필터처럼 제품명에 ${label} 이름이 적혀 있지만 다른 사업자가 만들거나 판 제품이에요. 위 건수에는 넣지 않았어요.</p>
  <ul class="records">${mentions.slice(0, 10).map(noticeRow)}</ul>
</section>`
    : null
}
${otherBrands(others)}`;
}

export function recallPage(record: RecallRecord, model: string, check: ModelCheck | null, related: RecallRecord[], brand: BrandEntry | undefined, others: OtherBrands | null, sending: { url: string; noticesAt: string }): Raw {
  const who = holder(record);
  const fields: [string, Raw | string][] = [
    ['브랜드', record.brand_raw || '공표문에 표기 없음'],
    ['사업자', record.company_raw || '공표문에 표기 없음'],
    ['공표일', dotted(record.published_date)],
    ['공표 기관', agencyOf(record)],
    ['조치', html`${typeTag(record)} <span class="aside">원문 표기: ${record.recall_type_raw || '없음'}</span>`],
    ...(record.made_period ? [['제조·소비기한', record.made_period] as [string, string]] : []),
    ['사유', record.hazard_summary || '공표 원문에서 확인하세요.'],
  ];
  return html`
<section class="card">
  <p class="crumb"><a href="/">대조하기</a> / <a href="/category/${record.category}">${CATEGORY_LABEL[record.category]}</a></p>
  <p class="flag">${check?.verdict === 'exact' ? ink({ tone: 'same', text: '제품·모델 번호 일치' }) : typeTag(record)}</p>
  <h1>${titleOf(record)}</h1>
  <dl class="fields">${fields.map(([key, value]) => html`<div><dt>${key}</dt><dd>${value}</dd></div>`)}</dl>
  <a class="button button-line" href="${record.official_url}" target="_blank" rel="noopener">${agencyOf(record)} 원문 열기${icon.out}</a>
  ${disclaimer()}
</section>
<section class="card" aria-labelledby="check-title">
  <h2 id="check-title">내 제품이 대상인지 확인하기</h2>
  ${modelChecker({
    action: `/recall/${record.id}`,
    recall: record.id,
    value: model,
    example: record.model_numbers.find((number) => number.length <= 18),
    result: check ? verdictText(check, record) : null,
  })}
  ${folded(record.all_lots ? '유통된 모든 제조번호가 대상' : `공표된 모델·번호 ${record.model_numbers.length + record.barcodes.length}개`, html`
    <ul class="codes">${[...record.model_numbers, ...record.barcodes].map((number) => html`<li class="code">${number}</li>`)}</ul>`, { open: record.model_numbers.length <= 3 })}
</section>
${nextSteps({
  keep: { brand: who, slug: brand?.slug ?? '', model, category: record.category, recall: record.id },
  send: {
    url: model ? `${sending.url}?model=${encodeURIComponent(model)}` : sending.url,
    share: familyText(titleOf(record, 30)),
    trade: check && check.verdict !== 'too_short'
      ? `${titleOf(record, 30)} ${model}, ${sending.noticesAt} 기준 ${check.verdict === 'none' ? '이 공표의 번호 목록에서 미발견' : '정부 공표 대상 번호와 일치, 제조번호 확인 필요'}(당일 기준 참고용 · 안전 보증 아님)`
      : `${titleOf(record, 30)}, ${sending.noticesAt} 기준 정부 공표가 나온 제품, 라벨 번호 대조 필요(당일 기준 참고용 · 안전 보증 아님)`,
  },
  letter: inquiry(record, model),
})}
${
  brand
    ? html`<section class="card" aria-labelledby="related-title">
  <h2 id="related-title">${brand.label}의 다른 공표</h2>
  ${related.length ? html`<ul class="records">${related.slice(0, 5).map(noticeRow)}</ul>` : html`<p>2024년 이후 스냅샷에는 이 공표뿐이에요.</p>`}
  <p><a href="/brand/${encodeURIComponent(brand.slug)}">${brand.label} 전체 보기</a></p>
</section>`
    : null
}
${otherBrands(others)}`;
}

interface Named {
  id: string;
  name: string;
  slug: string | null;
  match: BrandMatch;
}

function makerRow(data: QuestionResultsResponse, products: Named[]): Raw {
  const [first] = products as [Named, ...Named[]];
  const { notices, brand } = first.match;
  // A notice on a model the answers name says more than a newer one on another model.
  const exact = [...new Set(products.flatMap((product) => product.match.sameProduct))];
  const shown = [...new Set([...exact, ...notices])].slice(0, 4);
  const about = products.map((product) => answersAbout([data], product, product.match));
  const naming = new Set(about.flatMap((each) => each.naming)).size;
  const warning = new Set(about.flatMap((each) => each.warning)).size;
  return html`<li>
    <p class="gov-brand"><span class="tx-icon">${goodsIcon(shown[0])}</span><a href="${brandHref(first.match, first.slug, first.id)}">${brand}</a> <span class="num">공표 ${notices.length}건</span></p>
    <ul class="answer-stamps">${products.slice(0, 4).map((product) => html`<li><span class="stamp-for">${product.name}<span class="aside">${noteOf(product.match)}</span></span>${pill(labelsOf(product.match)[0] as Parameters<typeof pill>[0])}</li>`)}</ul>
    <ul class="gov-notices">${shown.map((record) => html`<li>${dotted(record.published_date)} <a href="/recall/${record.id}">${record.product_name}</a> ${typeTag(record)}
      <a class="record-link" href="${record.official_url}" target="_blank" rel="noopener">${agencyOf(record)} 원문${icon.out}</a></li>`)}</ul>
    ${products.length > 4 ? html`<p class="aside">답변 속 제품 ${products.length - 4}개가 더 있어요.</p>` : null}
    <p class="aside">이 브랜드를 말한 답변 ${naming}건 중 리콜 언급 ${warning}건</p>
    ${genrankBrandSource(first.slug, first.name, data.week_start)}
  </li>`;
}

/** On a phone the notices for an answer come right under it, before the next answer. */
function underAnswer(answer: Answer, brands: Named[]): Raw {
  const ids = new Set(answer.entities.map(({ id }) => id));
  const named = brands.filter(({ id }) => ids.has(id));
  const tied = named.filter(({ match }) => match.notices.length).sort((a, b) => b.match.sameProduct.length - a.match.sameProduct.length);
  const rest = named.length - tied.length;
  return html`<div class="under-answer">
    <h4>이 답변에 나온 이름의 정부 공표</h4>
    ${tied.length ? html`<ul class="answer-stamps">${tied.slice(0, 5).map(({ name, match }) => {
      const notice = match.sameProduct[0] ?? match.notices[0];
      return html`<li><span class="stamp-for">${name}${notice ? html`<a class="aside" href="/recall/${notice.id}">${dotted(notice.published_date)} ${shorten(notice.product_name, 30)}</a>` : null}</span>${pill(labelsOf(match)[0] as Parameters<typeof pill>[0])}</li>`;
    })}</ul>` : null}
    ${tied.length > 5 ? html`<p class="aside">공표가 있는 이름 ${tied.length - 5}개는 아래 기록에 모았어요.</p>` : null}
    ${rest ? html`<p class="aside">${tied.length ? `나머지 ${rest}개 이름은` : `이름 ${rest}개 모두`} 이 표에서 공표 미발견</p>` : null}
    ${named.length ? null : html`<p class="aside">이 답변에서는 제품이나 브랜드 이름을 찾지 못했어요.</p>`}
  </div>`;
}

export function questionPage(data: QuestionResultsResponse, result: Result<unknown>, brands: Named[]): Raw {
  const answers = usableAnswers(data);
  const warned = answers.filter((answer) => recallWordsIn(answer.response_text).length).length;
  const withNotices = brands.filter((brand) => brand.match.notices.length);
  const without = brands.filter((brand) => !brand.match.notices.length);
  // Answers name many products of one brand, and its notices are the same for all of them.
  const makers = [...new Set(withNotices.map((brand) => brand.match.slug))].map((slug) => withNotices.filter((brand) => brand.match.slug === slug));
  const names = new Map(data.models.map((model) => [model.model_id, model.name]));
  const source = genrankSource(genrankQuestion(data.question.slug), 'GenRank 질문 원문', data.week_start);
  const categoryKey = data.question.categories[0];
  return html`
<section class="card">
  <p class="crumb"><a href="/">대조하기</a> / ${categoryKey ? html`<a href="/category/${categoryKey}">카테고리</a>` : 'AI 답변'}</p>
  <h1>"${data.question.text}"</h1>
  <p class="lede">AI 답변 중 리콜을 말한 답변은 <strong class="num">${outOf(warned, answers.length)}</strong>. ${makers.length ? html`답변에 나온 이름 ${brands.length}개 가운데 정부 공표가 있는 브랜드는 ${makers.length}곳(이름 ${withNotices.length}개)이고, 공표에 제품 이름까지 있는 것은 <strong>${withNotices.filter(({ match }) => match.sameProduct.length).length}개</strong>예요.` : `답변에 나온 이름 ${brands.length}개의 공표는 찾지 못했어요.`}</p>
  <p class="card-meta">${source}</p>
  ${data.question.status === 'retired' ? html`<div class="notice" role="status"><strong>GenRank가 측정을 마친 질문이에요</strong><p>마지막으로 측정한 답변을 보여 드려요.${data.question.replaced_by ? html` <a href="/question/${encodeURIComponent(data.question.replaced_by)}">이어서 측정하는 질문 보기</a>` : null}</p></div>` : null}
  ${genrankNotice(result)}
  ${disclaimer()}
</section>
<div class="side-by-side">
  <section class="card" aria-labelledby="ai-title">
    <h2 id="ai-title">AI가 한 말</h2>
    ${answers.length ? answers.map((answer) => html`<article class="answer-text">
      <h3>${names.get(answer.model_id) ?? answer.model_id}</h3>
      ${answerBody(answer.response_text)}
      <p class="aside">${recallWordsIn(answer.response_text).length ? `리콜 관련 표현: ${recallWordsIn(answer.response_text).join(', ')}` : '리콜 관련 표현 없음'}</p>
      ${genrankSource(genrankQuestion(data.question.slug), 'GenRank 답변 원문', answer.week_start)}
      ${underAnswer(answer, brands)}
    </article>`) : html`<p>이번 주에 받은 답변이 없어요. GenRank 질문 원문에서 지난 측정을 확인하세요.</p>`}
  </section>
  <section class="card" aria-labelledby="gov-title">
    <h2 id="gov-title">정부가 공표한 기록</h2>
    ${makers.length ? html`<ul class="gov">${makers.map((products) => makerRow(data, products))}</ul>` : html`<p>답변에 나온 브랜드 가운데 2024년 이후 스냅샷에 공표가 있는 곳은 없어요.</p>`}
    ${without.length ? html`<h3 class="gov-rest">공표와 이어지지 않은 이름 ${without.length}개</h3>
    <p class="aside">이 표에서 같은 브랜드의 공표를 찾지 못했어요. 브랜드 없이 모델명만 적힌 이름은 눌러서 직접 대조하세요.</p>
    <p class="aside">${without.map((brand, at) => html`${at ? ' · ' : ''}<a href="${brandHref(brand.match, brand.slug, brand.id)}">${brand.name}</a>`)}</p>` : null}
  </section>
</div>`;
}

export const messagePage = (title: string, body: string, notice: Raw | null = null): Raw => html`
<section class="card message">
  <h1>${title}</h1>
  <p>${body}</p>
  ${notice}
  <a class="button button-ink" href="/">첫 화면으로 돌아가기</a>
</section>`;
