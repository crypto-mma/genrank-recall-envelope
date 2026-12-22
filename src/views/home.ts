import type { Result } from '../genrank/client.ts';
import { genrankBrand, genrankCategory } from '../genrank/links.ts';
import type { CategoriesResponse, Category } from '../genrank/types.ts';
import { matchBrand, recallCategoryOf, type RecallIndex, type SearchResult } from '../recalls/match.ts';
import { CATEGORY_LABEL, type RecallCategory } from '../recalls/types.ts';
import { html, type Raw } from './html.ts';
import { DISCLAIMER, dotted, genrankNotice, genrankSource, icon, noticeRow, typeTag } from './parts.ts';

export const HEADLINE = '결제 전, AI가 추천한 브랜드의 정부 리콜·회수 기록을 10초 만에 대조하세요.';

/** Kept on one line in the headline; browsers would otherwise break at the dot. */
const UNBROKEN = '리콜·회수';
const [before = '', after = ''] = HEADLINE.split(UNBROKEN);

/** Real notices that open with a label number already filled in. */
export const PRESETS = [
  { id: 'kats-10022122', model: 'STH-600G', shown: 'STH-600G', name: '스타벅스 가습기', say: '사은품으로 받은 스타벅스 가습기' },
  { id: 'kats-10021263', model: 'A1642', shown: 'A1642', name: '앤커 보조배터리', say: '가방 속 앤커 보조배터리' },
  { id: 'kats-10020829', model: 'YOYO3', shown: 'YOYO3', name: '스토케 요요3 유모차', say: '중고로 들인 스토케 유모차' },
  { id: 'food-3000204999', model: '2026-12-25', shown: '소비기한 2026.12.25', name: '메타그린 슬림업', say: '찬장 속 메타그린 슬림업' },
];

/** Shopping categories shown first, in the order people tend to check before paying. */
export const FRONT_KEYS = [
  'products-electronics-power',
  'products-baby-strollers',
  'products-vehicles-suvs',
  'products-health-vitamins',
  'products-home-bedding',
  'products-beauty-suncare',
];

export function frontCategories(categories: Category[]): Category[] {
  const byKey = new Map(categories.map((category) => [category.key, category]));
  const first = FRONT_KEYS.flatMap((key) => byKey.get(key) ?? []);
  if (first.length >= FRONT_KEYS.length) return first;
  const rest = categories.filter(
    (category) => !first.includes(category) && category.leaders.length > 0 && recallCategoryOf(category),
  );
  return [...first, ...rest].slice(0, FRONT_KEYS.length);
}

export function home(options: {
  index: RecallIndex;
  categories: Result<CategoriesResponse>;
  week: string | null;
  query: string;
  found: SearchResult | null;
}): Raw {
  const { index, categories, week, query, found } = options;
  const { snapshot } = index;
  const presets = PRESETS.flatMap((preset) => {
    const record = index.byId.get(preset.id);
    return record ? [{ ...preset, record }] : [];
  });
  const recent = snapshot.records
    .filter((record) => ['appliances', 'baby', 'cosmetics', 'food'].includes(record.category))
    .slice(0, 5);
  const counts = snapshot.records.reduce<Partial<Record<RecallCategory, number>>>(
    (sum, record) => ({ ...sum, [record.category]: (sum[record.category] ?? 0) + 1 }),
    {},
  );
  return html`
<section class="desk">
  <div class="desk-search">
  <h1>${before}<span class="whole">${UNBROKEN}</span>${after}</h1>
  <form class="envelope" action="/" method="get" role="search">
    <svg class="flap" viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0 300 66 600 0" vector-effect="non-scaling-stroke"/></svg>
    <p class="seal"><span>정부 공표</span><strong>${snapshot.records.length.toLocaleString('ko-KR')}건</strong></p>
    <label for="q">브랜드나 라벨의 모델명</label>
    <div class="field-row">
      <input id="q" name="q" type="search" value="${query}" placeholder="예: 앤커, A1642" autocomplete="off" required minlength="2">
      <button class="button button-ink" type="submit">대조하기</button>
      <button class="button button-line" type="button" data-scan="q">${icon.scan}라벨 스캔</button>
    </div>
    <p class="envelope-note">특정 모델·제조번호 공표 이력 확인 · 브랜드 전체 평가 아님</p>
  </form>
  </div>
  ${found ? results(query, found) : null}
  <div class="desk-presets">
  <h2 class="presets-title">실제 공표로 바로 대조</h2>
  <ol class="presets">
    ${presets.map(
      ({ record, model, shown, say }) => html`<li><a href="/recall/${record.id}?model=${encodeURIComponent(model)}">
        <span class="preset-say">${say}</span>
        <span class="code">${shown}</span>
        <span class="preset-meta">${typeTag(record)}${CATEGORY_LABEL[record.category]} · ${dotted(record.published_date)} 공표</span>
      </a></li>`,
    )}
  </ol>
  </div>
</section>

<section aria-label="대조 기준"><p class="fairness">${DISCLAIMER} 2024년부터 ${dotted(snapshot.to)}까지 올라온 공표에서 찾아요.</p></section>

<section id="categories" aria-labelledby="categories-title">
  <h2 id="categories-title">AI가 자주 추천한 브랜드와 정부 공표</h2>
  ${genrankNotice(categories)}
  ${
    categories.ok
      ? html`<div class="table-wrap"><table class="ledger">
    <thead><tr><th scope="col">카테고리</th><th scope="col">AI 추천 상위 3개와 그 브랜드의 공표</th><th scope="col">출처·측정 주</th></tr></thead>
    <tbody>${frontCategories(categories.data.categories).map((category) => categoryRow(index, category, week))}</tbody>
  </table></div>`
      : null
  }
  <h3>정부 공표만 종류별로 보기</h3>
  <ul class="kinds">
    ${(Object.keys(CATEGORY_LABEL) as RecallCategory[]).map(
      (key) => html`<li><a href="/category/${key}">${CATEGORY_LABEL[key]} <span class="num">${(counts[key] ?? 0).toLocaleString('ko-KR')}건</span></a></li>`,
    )}
  </ul>
</section>

<section id="box" class="box" aria-labelledby="box-title">
  <h2 id="box-title">내 집 보관함</h2>
  <p>집에 있는 제품을 넣어 두면, 다시 열 때마다 새로 나온 공표가 있는지 대조해요. 이 브라우저에만 저장돼요.</p>
  <ul class="kept" data-box></ul>
  <form class="field-row" data-box-form>
    <label class="visually-hidden" for="box-brand">브랜드</label>
    <input id="box-brand" name="brand" type="text" placeholder="브랜드" required minlength="2" autocomplete="off">
    <label class="visually-hidden" for="box-model">모델명</label>
    <input id="box-model" name="model" type="text" placeholder="모델명 (선택)" autocomplete="off">
    <button class="button button-line" type="submit">${icon.keep}넣기</button>
  </form>
</section>

<section aria-labelledby="recent-title">
  <h2 id="recent-title">최근 올라온 소비재 공표</h2>
  <ul class="records">${recent.map(noticeRow)}</ul>
</section>

<section aria-labelledby="sources-title">
  <h2 id="sources-title">어디까지 확인했나요</h2>
  <div class="table-wrap"><table class="ledger coverage">
    <thead><tr><th scope="col">정부 포털</th><th scope="col">읽은 공표</th><th scope="col">범위</th></tr></thead>
    <tbody>${snapshot.sources.map(
      (source) => html`<tr>
        <th scope="row"><a href="https://${source.host}/" target="_blank" rel="noopener">${source.portal}${icon.out}</a></th>
        <td class="num" data-label="읽은 공표">${source.status === 'collected' ? `${source.kept.toLocaleString('ko-KR')}건` : '읽지 않음'}</td>
        <td data-label="범위">${source.note}</td></tr>`,
    )}</tbody>
  </table></div>
</section>`;
}

function categoryRow(index: RecallIndex, category: Category, week: string | null): Raw {
  const scope = recallCategoryOf(category) ?? undefined;
  const name = category.name_ko ?? category.name_en;
  return html`<tr>
    <th scope="row"><a href="/category/${category.key}">${name}</a></th>
    <td><ul class="leaders">${category.leaders.map((leader, at) => {
      const match = matchBrand(index, leader.name, [], scope);
      const href = match.slug ? `/brand/${match.slug}` : `/brand/${encodeURIComponent(leader.slug ?? leader.id)}`;
      return html`<li><span class="num rank">${at + 1}</span><a href="${href}">${leader.name}</a> <span class="num ${match.notices.length ? 'found' : 'clear'}">${match.notices.length}건</span>${match.sameProduct.length ? html` <span class="aside">이 제품명 ${match.sameProduct.length}건</span>` : null}${match.elsewhere.length ? html` <span class="aside">다른 품목 ${match.elsewhere.length}건</span>` : null}${leader.slug ? html`<a class="mini" href="${genrankBrand(leader.slug)}" target="_blank" rel="noopener" aria-label="GenRank에서 ${leader.name} 보기">${icon.out}</a>` : null}</li>`;
    })}</ul></td>
    <td data-label="출처">${genrankSource(genrankCategory(category.key), `GenRank ${name}`, week)}</td>
  </tr>`;
}

function results(query: string, found: SearchResult): Raw {
  const nothing = !found.brands.length && !found.models.length && !found.products.length;
  const exact = found.models.filter(({ check }) => check.verdict === 'exact');
  return html`<div class="results" role="region" aria-label="대조 결과">
    <h2>"${query}" 대조 결과</h2>
    ${
      nothing
        ? html`<p class="answer clear">이 이름이나 번호로 등록된 공표를 찾지 못했어요.</p>
          <p>띄어쓰기나 앞자리만으로 다시 찾아보세요. 공표가 없다는 것이 안전하다는 뜻은 아니에요.</p>
          <p><button class="button button-line" type="button" data-keep data-brand="${query}" data-slug="" data-model="" data-category="">${icon.keep}<span data-keep-label>내 집 보관함에 넣기</span></button></p>`
        : null
    }
    ${
      found.models.length
        ? html`<p class="answer found">${exact.length ? `공표된 번호와 일치하는 기록이 ${exact.length}건 있어요.` : `앞자리가 같은 기록이 ${found.models.length}건 있어요. 라벨의 나머지 글자도 확인하세요.`}</p>
          <ul class="records">${found.models.slice(0, 6).map(({ record }) => noticeRow(record))}</ul>`
        : null
    }
    ${
      found.brands.length
        ? html`<ul class="brand-hits">${found.brands.map(
            (brand) => html`<li><a href="/brand/${encodeURIComponent(brand.slug)}">${brand.label}</a> <span class="num ${brand.notices.length ? 'found' : 'clear'}">공표 ${brand.notices.length}건</span>${brand.mentions.length ? html` <span class="aside">제품명에만 이름이 나온 공표 ${brand.mentions.length}건</span>` : null}</li>`,
          )}</ul>`
        : null
    }
    ${
      found.products.length && !found.models.length
        ? html`<h3>제품명에 "${query}"가 들어간 공표</h3><ul class="records">${found.products.slice(0, 6).map(noticeRow)}</ul>`
        : null
    }
  </div>`;
}
