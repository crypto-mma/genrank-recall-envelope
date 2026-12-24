import type { Result } from '../genrank/client.ts';
import { genrankBrand, genrankCategory } from '../genrank/links.ts';
import type { CategoriesResponse, Category } from '../genrank/types.ts';
import { matchBrand, recallCategoryOf, type RecallIndex, type SearchResult } from '../recalls/match.ts';
import { CATEGORY_LABEL, type RecallCategory } from '../recalls/types.ts';
import { html, Raw } from './html.ts';
import { latestWeek } from '../weeks.ts';
import { FRONT_KEYS } from '../categories.ts';
import { boxBody } from './box.ts';
import { checkedSheet, pasteForm, resultCard, type AnswerSource, type Checked } from './check.ts';
import { evidenceCard } from './evidence.ts';
import { DISCLAIMER, dotted, emptyState, folded, genrankNotice, genrankSource, icon, ink, inks, itemsOf, noticeRow, pill, NOT_FOUND } from './parts.ts';

export const HEADLINE = 'AI가 추천한 물건, 정부 리콜·회수 공표와 대조하세요';
export const MOMENT = 'AI 추천을 받은 직후 · 집에 있거나 중고로 들인 물건의 번호 대조';

/** Kept on one line in the headline; browsers would otherwise break at the dot. On a phone the line breaks after the comma. */
const UNBROKEN = '리콜·회수';
const [before = '', after = ''] = HEADLINE.split(UNBROKEN);
const headline = html`${before.split(/(?<=, )/).map((part, at) => html`${at ? new Raw('<br class="phone">') : null}${part}`)}<span class="whole">${UNBROKEN}</span>${after}`;

/** Real notices that open with a label number already filled in. */
export const PRESETS = [
  { id: 'kats-10022122', model: 'STH-600G', shown: 'STH-600G', name: '스타벅스 가습기', say: '스타벅스 가습기' },
  { id: 'kats-10021263', model: 'A1642', shown: 'A1642', name: '앤커 보조배터리', say: '앤커 보조배터리' },
  { id: 'kats-10020829', model: 'YOYO3', shown: 'YOYO3', name: '스토케 요요3 유모차', say: '스토케 유모차' },
  { id: 'food-3000204999', model: '2026-12-25', shown: '소비기한 2026.12.25', name: '메타그린 슬림업', say: '메타그린' },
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
  /** One real answer, already checked, so the first HTML shows what the site does. */
  preview: (Checked & { source: AnswerSource }) | null;
}): Raw {
  const { index, categories, week, query, found, preview } = options;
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
  const naming = latestWeek.recommendation_questions.naming_a_brand_with_notices;
  const looking = query !== '';
  const tab = (name: string, chosen: boolean, words: string) => html`<button type="button" role="tab" id="tab-${name}" aria-controls="${name}" aria-selected="${chosen ? 'true' : 'false'}" data-tab="${name}">${words}</button>`;
  const closed = (shut: boolean) => (shut ? new Raw(' hidden') : null);
  return html`
<section class="hero">
  <h1>${headline}</h1>
  <p class="hero-meta">정부 공표 ${snapshot.records.length.toLocaleString('ko-KR')}건과 대조 · 그 공표를 짚은 AI 답변 <a class="whole" href="#evidence">${naming.answers}건 중 ${naming.warned}건</a></p>
</section>

<div class="desk">
<section class="card" aria-label="대조하기">
  <div class="seg" role="tablist" aria-label="대조 방법">${tab('paste', !looking, 'AI 답변 확인')}${tab('number', looking, '모델·바코드 확인')}</div>
  <div id="paste" role="tabpanel" aria-labelledby="tab-paste" data-panel="paste"${closed(looking)}>${pasteForm()}</div>
  <div id="number" role="tabpanel" aria-labelledby="tab-number" data-panel="number"${closed(!looking)}>
    <form action="/" method="get" role="search">
      <label class="visually-hidden" for="q">브랜드나 라벨의 모델명</label>
      <div class="field-row">
        <input id="q" name="q" type="search" value="${query}" placeholder="앤커, A1642" autocomplete="off" required minlength="2">
        <button class="button button-line" type="button" data-scan="q">${icon.scan}라벨 스캔</button>
      </div>
      <button class="button button-ink" type="submit">정부 공표와 대조하기</button>
    </form>
    ${found ? null : html`<div class="chips">${presets.map(
      ({ record, model, shown, say }) => html`<a class="chip" href="/recall/${record.id}?model=${encodeURIComponent(model)}"><span class="preset-say">${say}</span> <span class="code">${shown}</span></a>`,
    )}</div>`}
  </div>
</section>
${found ? results(query, found) : null}
${resultCard(preview && !found ? checkedSheet(preview, 'AI 답변에 찍힌 리콜 도장') : null, Boolean(found))}
${evidenceCard(latestWeek)}
</div>

<section class="card drawer-list" id="more" aria-label="더 보기">
  ${folded('카테고리별 AI 추천 대조', html`
    ${genrankNotice(categories)}
    ${categories.ok ? html`<ul class="shelves">${frontCategories(categories.data.categories).map((category) => shelf(index, category, week))}</ul>` : null}
    <h3>정부 공표만 종류별로 보기</h3>
    <ul class="kinds">${(Object.keys(CATEGORY_LABEL) as RecallCategory[]).map(
      (key) => html`<li><a class="chip" href="/category/${key}">${CATEGORY_LABEL[key]} <span class="num">${(counts[key] ?? 0).toLocaleString('ko-KR')}건</span></a></li>`,
    )}</ul>`, { id: 'categories' })}
  ${folded('내 집 보관함', boxBody(), { id: 'box', aside: html`<span data-box-count></span>` })}
  ${folded('최근 올라온 소비재 공표 5건', html`<ul class="records">${recent.map(noticeRow)}</ul>`, { id: 'recent' })}
  ${folded('수집 출처 · 대조 기준 · 공정성 안내', html`
    <p>${DISCLAIMER} 2024년부터 ${dotted(snapshot.to)}까지 올라온 공표에서 찾아요.</p>
    <p>이럴 때 쓰세요: ${MOMENT}. <a href="#evidence-drawer" data-open="evidence-drawer">숫자를 센 방법 보기</a></p>
    <div class="table-wrap"><table class="ledger coverage">
      <thead><tr><th scope="col">정부 포털</th><th scope="col">읽은 공표</th><th scope="col">범위</th></tr></thead>
      <tbody>${snapshot.sources.map(
        (source) => html`<tr>
          <th scope="row"><a href="https://${source.host}/" target="_blank" rel="noopener">${source.portal}${icon.out}</a></th>
          <td class="num" data-label="읽은 공표">${source.status === 'collected' ? `${source.kept.toLocaleString('ko-KR')}건` : '읽지 않음'}</td>
          <td data-label="범위">${source.note}</td></tr>`,
      )}</tbody>
    </table></div>`, { id: 'sources-drawer' })}
</section>

<nav class="card ways" aria-labelledby="ways-title">
  <h2 id="ways-title">따로 열리는 화면</h2>
  <ul>
    ${way('브랜드', '/brand/stokke', '스토케 공표와 대상 모델', [['/brand/bugaboo', '부가부'], ['/recall/kats-10021263', '앤커 A1642 공표']])}
    ${way('카테고리', '/category/strollers', '유모차 AI 추천과 공표 대조', [['/category/power-banks', '보조배터리'], ['/category/suvs', 'SUV']])}
    ${way('질문', '/q/lightweight-strollers-travel-ko', '"여행용으로 좋은 경량 유모차는?"', [['/q/suvs-offer-value-price-ko', '가성비 좋은 SUV']])}
    ${way('주간 기록', `/week/${latestWeek.week}`, `${latestWeek.week}주 대조 기록`, [['/feed.xml', 'RSS']])}
  </ul>
</nav>`;
}

const way = (kind: string, href: string, title: string, more: [string, string][]) => html`<li><span>${kind}</span><p><a href="${href}"><b>${title}</b><span class="code">${href}</span></a>${more.map(([to, words]) => html`<a class="way-more" href="${to}">${words}</a>`)}</p></li>`;

/** One category: its page, its GenRank source and the three names AI gives most often. */
function shelf(index: RecallIndex, category: Category, week: string | null): Raw {
  const scope = recallCategoryOf(category) ?? undefined;
  const name = category.name_ko ?? category.name_en;
  return html`<li>
    <div class="card-head"><a class="shelf-name" href="/category/${category.key}">${name}</a>${genrankSource(genrankCategory(category.key), 'GenRank', week, name)}</div>
    <ul class="leaders">${category.leaders.map((leader, at) => {
      const match = matchBrand(index, leader.name, [], scope);
      const href = match.slug ? `/brand/${match.slug}` : `/brand/${encodeURIComponent(leader.slug ?? leader.id)}`;
      return html`<li><span class="num rank">${at + 1}</span><span class="leader-name"><a href="${href}">${leader.name}</a>${leader.slug ? html`<a class="mini" href="${genrankBrand(leader.slug)}" target="_blank" rel="noopener noreferrer" aria-label="GenRank에서 ${leader.name} 보기">GenRank${icon.out}</a>` : null}</span>${inks(match)}</li>`;
    })}</ul>
  </li>`;
}

function results(query: string, found: SearchResult): Raw {
  const nothing = !found.brands.length && !found.models.length && !found.products.length;
  const exact = found.models.filter(({ check }) => check.verdict === 'exact');
  return html`<section class="card results" aria-label="대조 결과">
    <h2>"${query}" 대조 결과</h2>
    ${
      nothing
        ? emptyState('등록된 공표를 찾지 못했어요', '띄어쓰기를 빼거나 앞자리만으로 다시 찾아보세요. 안전하다는 보증은 아니에요.', html`
          <button class="button button-line" type="button" data-scan="q">${icon.scan}라벨 다시 읽기</button>
          <button class="button button-line" type="button" data-keep data-brand="${query}" data-slug="" data-model="" data-category="">${icon.keep}<span data-keep-label>내 집 보관함에 넣기</span></button>`, 'p')
        : null
    }
    ${
      found.models.length
        ? html`<p class="answer">${exact.length ? html`${ink({ tone: 'same', text: `번호 일치 ${exact.length}건` })} 공표된 번호와 같아요` : `앞자리가 같은 기록이 ${found.models.length}건 있어요. 라벨의 나머지 글자도 확인하세요.`}</p>
          <ul class="records">${found.models.slice(0, 6).map(({ record }) => noticeRow(record))}</ul>`
        : null
    }
    ${
      found.brands.length
        ? html`<ul class="brand-hits">${found.brands.map(
            (brand) => html`<li><span><a href="/brand/${encodeURIComponent(brand.slug)}">${brand.label}</a>${brand.notices.length ? html`<span class="aside">${itemsOf(brand.notices)}</span>` : null}${brand.mentions.length ? html`<span class="aside">제품명에만 이름이 나온 공표 ${brand.mentions.length}건</span>` : null}</span>${pill(brand.notices.length ? { tone: 'brand', text: `이 브랜드 공표 ${brand.notices.length}건 (${itemsOf(brand.notices)})` } : { tone: 'clear', text: NOT_FOUND })}</li>`,
          )}</ul>`
        : null
    }
    ${
      found.products.length && !found.models.length
        ? html`<h3>제품명에 "${query}"가 들어간 공표</h3><ul class="records">${found.products.slice(0, 6).map(noticeRow)}</ul>`
        : null
    }
  </section>`;
}
