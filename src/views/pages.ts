import type { AuditRow, CategoryAudit } from '../audit.ts';
import { answersAbout, usableAnswers } from '../audit.ts';
import type { Result } from '../genrank/client.ts';
import { genrankBrand, genrankCategory, genrankQuestion } from '../genrank/links.ts';
import type { EntityOverviewResponse, QuestionResultsResponse, RankingRow } from '../genrank/types.ts';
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
  genrankBrandSource,
  genrankNotice,
  genrankSource,
  holder,
  icon,
  inquiry,
  keepButton,
  modelChecker,
  noticeRow,
  stamp,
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
      return html`<strong class="found">앞자리가 같아요.</strong> 공표에 적힌 번호: ${check.matched}. 라벨의 나머지 글자를 원문과 비교하세요.`;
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

export function categoryPage(audit: CategoryAudit): Raw {
  const { name, key, rows, withNotices, withoutNotices, weekStart } = audit;
  const source = genrankSource(genrankCategory(key), `GenRank ${name}`, weekStart);
  return html`
<section class="sheet">
  <p class="crumb"><a href="/">대조하기</a> / 카테고리</p>
  <h1>${name}: AI 추천 상위 ${withNotices.length ? html`<span class="whole">${rows.length}개 중 ${withNotices.length}개는</span> 정부 공표가 있는 브랜드예요` : html`${rows.length}개의 브랜드에서 정부 공표를 찾지 못했어요`}</h1>
  <dl class="versus">
    <div><dt>AI 답변 원문 속 리콜 언급</dt><dd><strong class="num">${audit.answersWithRecallWords}</strong><span>답변 ${audit.answers}건 중</span></dd></div>
    <div><dt>같은 브랜드의 정부 공표</dt><dd><strong class="num found">${audit.notices}</strong><span>브랜드 ${new Set(withNotices.map((row) => row.match.slug)).size}곳, 겹치는 공표는 한 번만</span></dd></div>
  </dl>
  <p>${source}</p>
  ${audit.answersResult ? genrankNotice(audit.answersResult) : null}
  ${disclaimer()}
</section>
<section aria-labelledby="ranked-title">
  <h2 id="ranked-title">추천 순위대로 대조한 표</h2>
  <div class="table-wrap"><table class="ledger audit">
    <thead><tr><th scope="col">AI 추천</th><th scope="col">브랜드·제품</th><th scope="col">브랜드의 정부 공표</th><th scope="col">AI 답변의 리콜 언급</th><th scope="col">출처·측정 주</th></tr></thead>
    <tbody>${rows.map((row) => auditRow(row, weekStart))}</tbody>
  </table></div>
</section>
${
  withoutNotices.length
    ? html`<section aria-labelledby="clear-title">
  <h2 id="clear-title">공표 이력 0건인 같은 카테고리 브랜드</h2>
  <p>AI 추천 상위 브랜드 가운데 2024년 이후 스냅샷에 공표가 없는 곳이에요. 안전 보증이 아니라 비교를 시작할 목록이에요.</p>
  ${alternatives(withoutNotices, weekStart)}
</section>`
    : null
}
${
  audit.questions.length
    ? html`<section aria-labelledby="asked-title">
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

/** GenRank often ranks a single product, while a brand's notices cover all of its products. */
const sameProductNote = (match: BrandMatch): Raw | null =>
  match.sameProduct[0]
    ? html`<span class="aside">이 중 ${match.product} 이름이 적힌 공표 ${match.sameProduct.length}건, 최근 <a href="/recall/${match.sameProduct[0].id}">${dotted(match.sameProduct[0].published_date)}</a></span>`
    : null;

function auditRow({ rank, match, naming, warning }: AuditRow, week: string | null): Raw {
  const count = match.notices.length;
  return html`<tr>
    <td class="num rank" data-label="AI 추천">${rank.rank}위</td>
    <th scope="row"><a href="${brandHref(match, rank.slug, rank.id)}">${rank.name}</a></th>
    <td data-label="브랜드의 정부 공표"><span class="num ${count ? 'found' : 'clear'}">${count}건</span>${count ? html`<span class="aside">${typeSummary(match.notices)}</span>` : null}${sameProductNote(match)}${match.elsewhere.length ? html`<span class="aside">다른 품목 공표 ${match.elsewhere.length}건</span>` : null}${match.mentions.length ? html`<span class="aside">제품명에만 이름이 나온 ${match.mentions.length}건은 뺐어요</span>` : null}</td>
    <td class="num" data-label="AI 답변의 리콜 언급">${naming.length ? `${naming.length}건 중 ${warning.length}건` : '답변에 없음'}</td>
    <td data-label="출처">${genrankBrandSource(rank.slug, rank.name, week)}</td>
  </tr>`;
}

export const alternatives = (rows: AuditRow[], week: string | null) => html`
  <ul class="alternatives">${rows.slice(0, 6).map(
    ({ rank, match }) => html`<li>
      <a class="alt-name" href="${brandHref(match, rank.slug, rank.id)}">${rank.name}</a>
      <span class="clear num">공표 0건</span>
      <span class="num">AI 추천 ${rank.rank}위</span>
      ${genrankBrandSource(rank.slug, rank.name, week)}</li>`,
  )}</ul>`;

export const otherBrands = (others: OtherBrands | null): Raw | null =>
  others?.rows.length
    ? html`<section aria-labelledby="others-title">
  <h2 id="others-title">${others.categoryName}에서 공표 이력 0건인 브랜드</h2>
  <p>같은 카테고리에서 AI가 추천한 브랜드 중 스냅샷에 공표가 없는 곳이에요.</p>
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
<section class="sheet">
  <p class="crumb"><a href="/">대조하기</a> / 정부 공표</p>
  <h1>${CATEGORY_LABEL[category]} 정부 공표 ${records.length.toLocaleString('ko-KR')}건</h1>
  <p>${dotted(index.snapshot.from)}부터 ${dotted(index.snapshot.to)}까지예요. ${typeSummary(records)}.</p>
  ${disclaimer()}
</section>
<section aria-label="공표 목록">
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
}

export function brandPage(view: BrandView): Raw {
  const { label, slug, entry, entity, homes, products, others, week, model, hit } = view;
  const notices = entry?.notices ?? [];
  const mentions = entry?.mentions ?? [];
  const overview = entity?.ok ? entity.data : null;
  const lead = hit?.record ?? notices[0];
  const category = lead?.category ?? 'other';
  const example = notices.flatMap((record) => record.model_numbers).find((number) => /[A-Za-z]/.test(number) && number.length <= 18);
  return html`
<section class="sheet">
  <p class="crumb"><a href="/">대조하기</a> / 브랜드</p>
  <div class="sheet-head">
    <h1>${label} 정부 공표 ${notices.length}건</h1>
    ${stamp(notices.length)}
  </div>
  <p>${
    notices.length
      ? `${typeSummary(notices)}. 가장 최근 공표는 ${dotted(notices[0]?.published_date ?? '')}이에요. 대상은 아래에 적힌 모델과 제조번호뿐이에요.`
      : '2024년 이후 스냅샷에서 이 브랜드나 사업자 이름으로 나온 공표를 찾지 못했어요. 안전하다는 보증은 아니에요.'
  }</p>
  ${disclaimer()}
  ${entity ? genrankNotice(entity) : null}
  ${
    products.length || homes.length
      ? html`<ul class="ranks">${products.map(
          ({ key, category: name, rank, week: measured }) => html`<li><a href="/category/${key}">${name}</a> <strong class="num">AI 추천 ${rank.rank}위</strong> ${rank.name}${genrankBrandSource(rank.slug, rank.name, measured)}</li>`,
        )}${homes.filter(({ key }) => !products.some((product) => product.key === key)).slice(0, 4 - products.length).map(
          (ranked) => html`<li>${ranked.name_ko ?? ranked.key} <strong class="num">AI 추천 ${ranked.rank}위</strong>${genrankSource(genrankCategory(ranked.key), `GenRank ${ranked.name_ko ?? ranked.key}`, week)}</li>`,
        )}</ul>`
      : null
  }
  ${overview ? html`<p>${genrankSource(genrankBrand(overview.entity.slug ?? slug), `GenRank ${overview.entity.name}`, week)}</p>` : null}
</section>
${
  notices.length
    ? html`<section aria-labelledby="check-title">
  <h2 id="check-title">내 제품이 대상인지 대조하기</h2>
  ${modelChecker({
    action: `/brand/${encodeURIComponent(slug)}`,
    brand: label,
    value: model,
    example,
    result: model ? (hit ? html`${verdictText(hit.check, hit.record)} <a href="/recall/${hit.record.id}?model=${encodeURIComponent(model)}">해당 공표 보기</a>` : html`<strong class="clear">${label} 공표 ${notices.length}건의 목록에는 없는 번호예요.</strong> 제조 기간으로만 정한 대상도 있으니 원문도 확인하세요.`) : null,
  })}
</section>
<section aria-labelledby="list-title">
  <h2 id="list-title">공표 목록</h2>
  <ul class="records">${notices.slice(0, 40).map(noticeRow)}</ul>
  ${notices.length > 40 ? html`<p>최근 40건을 보여 드려요. 나머지 ${notices.length - 40}건도 모델명 대조에는 들어 있어요.</p>` : null}
</section>`
    : null
}
<section class="keep-row"><p>${label} 제품이 집에 있나요? 넣어 두면 새 공표가 나왔는지 다음에 바로 알 수 있어요.</p>${keepButton({ brand: label, slug, model, category })}</section>
${lead ? inquiry(lead, model) : null}
${
  mentions.length
    ? html`<section aria-labelledby="mention-title">
  <h2 id="mention-title">제품명에만 이름이 나온 공표 ${mentions.length}건</h2>
  <p>호환 필터처럼 제품명에 ${label} 이름이 적혀 있지만 다른 사업자가 만들거나 판 제품이에요. 위 건수에는 넣지 않았어요.</p>
  <ul class="records">${mentions.slice(0, 10).map(noticeRow)}</ul>
</section>`
    : null
}
${otherBrands(others)}`;
}

export function recallPage(record: RecallRecord, model: string, check: ModelCheck | null, related: RecallRecord[], brand: BrandEntry | undefined, others: OtherBrands | null): Raw {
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
<section class="sheet">
  <p class="crumb"><a href="/">대조하기</a> / <a href="/category/${record.category}">${CATEGORY_LABEL[record.category]}</a></p>
  <div class="sheet-head">
    <h1>${titleOf(record)}</h1>
    ${stamp(1)}
  </div>
  <dl class="fields">${fields.map(([key, value]) => html`<div><dt>${key}</dt><dd>${value}</dd></div>`)}</dl>
  <p><a class="button button-line" href="${record.official_url}" target="_blank" rel="noopener">${agencyOf(record)} 원문 열기${icon.out}</a></p>
  ${disclaimer()}
</section>
<section aria-labelledby="check-title">
  <h2 id="check-title">내 제품이 대상인지 대조하기</h2>
  ${modelChecker({
    action: `/recall/${record.id}`,
    recall: record.id,
    value: model,
    example: record.model_numbers.find((number) => number.length <= 18),
    result: check ? verdictText(check, record) : null,
  })}
  <details class="models"${new Raw(record.model_numbers.length <= 12 ? ' open' : '')}>
    <summary>${record.all_lots ? '유통된 모든 제조번호가 대상' : `공표된 모델·번호 ${record.model_numbers.length + record.barcodes.length}개`}</summary>
    <ul class="codes">${[...record.model_numbers, ...record.barcodes].map((number) => html`<li class="code">${number}</li>`)}</ul>
  </details>
</section>
<section class="keep-row"><p>이 제품을 쓰고 있다면 보관함에 넣어 두세요.</p>${keepButton({ brand: who, slug: brand?.slug ?? '', model, category: record.category })}</section>
${inquiry(record, model)}
${
  brand
    ? html`<section aria-labelledby="related-title">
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
  const exact = products.flatMap((product) => product.match.sameProduct);
  const shown = [...new Set([...exact, ...notices])].slice(0, 4);
  const about = products.map((product) => answersAbout([data], product, product.match));
  const naming = new Set(about.flatMap((each) => each.naming)).size;
  const warning = new Set(about.flatMap((each) => each.warning)).size;
  const rest = products.length - 3;
  return html`<li>
    <p class="gov-brand"><a href="${brandHref(first.match, first.slug, first.id)}">${brand}</a> <span class="num found">브랜드 공표 ${notices.length}건</span></p>
    <ul class="gov-notices">${shown.map((record) => html`<li>${dotted(record.published_date)} <a href="/recall/${record.id}">${record.product_name}</a> ${typeTag(record)}
      <a class="record-link" href="${record.official_url}" target="_blank" rel="noopener">${agencyOf(record)} 원문${icon.out}</a></li>`)}</ul>
    <p class="aside">답변 속 제품: ${products.slice(0, 3).map((product) => product.name).join(', ')}${rest > 0 ? ` 외 ${rest}개` : ''}</p>
    <p class="aside">이 브랜드를 말한 답변 ${naming}건 중 리콜 언급 ${warning}건</p>
    ${genrankBrandSource(first.slug, first.name, data.week_start)}
  </li>`;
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
<section class="sheet">
  <p class="crumb"><a href="/">대조하기</a> / ${categoryKey ? html`<a href="/category/${categoryKey}">카테고리</a>` : 'AI 답변'}</p>
  <h1>"${data.question.text}"</h1>
  <p class="lede">AI 답변 ${answers.length}건 중 리콜을 말한 답변은 <strong class="num">${warned}건</strong>, 답변에 나온 ${brands.length}개 중 정부 공표가 있는 브랜드의 것은 <strong class="num found">${withNotices.length}개</strong>${makers.length ? `(${makers.length}개 브랜드)` : ''}예요.</p>
  <p>${source}</p>
  ${data.question.status === 'retired' ? html`<div class="notice" role="status"><strong>GenRank가 측정을 마친 질문이에요</strong><p>마지막으로 측정한 답변을 보여 드려요.${data.question.replaced_by ? html` <a href="/question/${encodeURIComponent(data.question.replaced_by)}">이어서 측정하는 질문 보기</a>` : null}</p></div>` : null}
  ${genrankNotice(result)}
  ${disclaimer()}
</section>
<div class="side-by-side">
  <section aria-labelledby="ai-title">
    <h2 id="ai-title">AI가 한 말</h2>
    ${answers.length ? answers.map((answer) => html`<article class="answer-text">
      <h3>${names.get(answer.model_id) ?? answer.model_id}</h3>
      ${answerBody(answer.response_text)}
      <p class="aside">${recallWordsIn(answer.response_text).length ? `리콜 관련 표현: ${recallWordsIn(answer.response_text).join(', ')}` : '리콜 관련 표현 없음'}</p>
      ${genrankSource(genrankQuestion(data.question.slug), 'GenRank 답변 원문', answer.week_start)}
    </article>`) : html`<p>이번 주에 받은 답변이 없어요. GenRank 질문 원문에서 지난 측정을 확인하세요.</p>`}
  </section>
  <section aria-labelledby="gov-title">
    <h2 id="gov-title">정부가 공표한 기록</h2>
    ${makers.length ? html`<ul class="gov">${makers.map((products) => makerRow(data, products))}</ul>` : html`<p>답변에 나온 브랜드 가운데 2024년 이후 스냅샷에 공표가 있는 곳은 없어요.</p>`}
    ${without.length ? html`<h3 class="gov-rest">공표와 이어지지 않은 이름 ${without.length}개</h3>
    <p class="aside">2024년 이후 스냅샷에서 같은 브랜드의 공표를 찾지 못했어요. 브랜드 없이 모델명만 적힌 이름은 눌러서 직접 대조하세요.</p>
    <p class="aside">${without.map((brand, at) => html`${at ? ' · ' : ''}<a href="${brandHref(brand.match, brand.slug, brand.id)}">${brand.name}</a>`)}</p>` : null}
  </section>
</div>`;
}

export const messagePage = (title: string, body: string, notice: Raw | null = null): Raw => html`
<section class="sheet">
  <h1>${title}</h1>
  <p>${body}</p>
  ${notice}
  <p><a class="button button-ink" href="/">브랜드·모델명으로 다시 찾기</a></p>
</section>`;
