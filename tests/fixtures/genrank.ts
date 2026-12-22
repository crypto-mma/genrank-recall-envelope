// Test data only, never bundled: stand-ins in the documented GenRank response shapes, checked against its OpenAPI file.
// Category keys, names and URL slugs are real; ranks, scores and answers are samples and say so on screen.

const WEEK = '2026-12-20';
const PREVIOUS = '2026-12-13';
const VERSION = '7.2';
const STAMP = '2026-12-21T03:00:00.000Z';

const uuid = (seed: string) => {
  let hash = 0x811c9dc5;
  for (const char of seed) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  const tail = hash.toString(16).padStart(8, '0');
  return `${tail}-0000-4000-8000-${tail.padStart(12, '0')}`;
};
const slugOf = (name: string) => name.toLowerCase().replace(/\s+/g, '-');
const entity = (name: string) => ({ id: uuid(name), slug: slugOf(name), name });
const meta = {
  api_version: 'v2',
  language: 'ko',
  scope: 'national',
  region_id: null,
  methodology_version: VERSION,
  week_start: WEEK,
  measured_at: STAMP,
  generated_at: STAMP,
};

interface Sample {
  key: string;
  name_ko: string;
  name_en: string;
  parent: string;
  brands: string[];
  question: string;
  /** Sample answers; the first brand list is what each one names. */
  answers: { text: string; names: string[] }[];
}

const says = (names: string[], rest: string) => ({
  text: `[예시 답변] 실제 AI 답변이 아니라 화면 확인용 문장이에요. ${names.join(', ')} 순으로 살펴보세요. ${rest}`,
  names,
});

const SAMPLES: Sample[] = [
  {
    key: 'products-electronics',
    name_ko: '전자기기 및 가젯',
    name_en: 'Electronics & Gadgets',
    parent: 'products',
    brands: ['삼성전자', 'LG전자', '앤커', '애플', '벨킨', 'Bose', '샤오미', '벤큐', 'Meta', '필립스'],
    question: '여행용 보조배터리 추천해 줘',
    answers: [
      says(['앤커', '벨킨', '샤오미'], '용량과 무게를 먼저 비교하면 고르기 쉬워요.'),
      says(['앤커', '삼성전자'], '앤커 일부 모델은 과열 우려로 리콜된 적이 있으니 모델명을 확인하세요.'),
      says(['벨킨', '앤커', '애플'], '맥세이프 지원 여부를 확인하세요.'),
    ],
  },
  {
    key: 'products-home-appliances-major',
    name_ko: '대형 가전',
    name_en: 'Major Appliances',
    parent: 'products-home',
    brands: ['LG전자', '삼성전자', '위닉스', '코웨이', '다이슨', '쿠쿠', '신일전자', '발뮤다'],
    question: '원룸에 둘 가습기나 제습기 추천해 줘',
    answers: [
      says(['위닉스', 'LG전자', '쿠쿠'], '방 크기에 맞는 용량을 고르세요.'),
      says(['LG전자', '삼성전자', '코웨이'], '필터 교체 비용도 함께 보세요.'),
    ],
  },
  {
    key: 'products-baby-strollers',
    name_ko: '유모차 및 카시트',
    name_en: 'Strollers & Car Seats',
    parent: 'products-baby',
    brands: ['스토케', '부가부', '줄즈', '잉글레시나', '리안', '다이치', '브라이텍스'],
    question: '비행기에 들고 탈 수 있는 유모차 추천해 줘',
    answers: [
      says(['스토케', '줄즈', '부가부'], '접은 크기를 항공사 기준과 비교하세요.'),
      says(['스토케', '잉글레시나'], '무게가 가벼운 순서로 살펴보세요.'),
    ],
  },
  {
    key: 'products-health-vitamins',
    name_ko: '비타민 및 영양제',
    name_en: 'Vitamins & Supplements',
    parent: 'products-health',
    brands: ['고려은단', '종근당건강', '아모레퍼시픽', '유한양행', '뉴트리원', '솔가', '나우푸드'],
    question: '직장인이 먹기 좋은 종합비타민 추천해 줘',
    answers: [
      says(['고려은단', '종근당건강', '솔가'], '하루 섭취량을 넘기지 않도록 하세요.'),
      says(['고려은단', '뉴트리원'], '식후에 드시면 속이 편해요.'),
    ],
  },
  {
    key: 'products-vehicles-ev',
    name_ko: '전기차',
    name_en: 'Electric Vehicles',
    parent: 'products-vehicles',
    brands: ['현대자동차', '기아', '테슬라', 'BYD', 'BMW', '볼보자동차', '폴스타', 'KG모빌리티'],
    question: '첫 차로 살 만한 전기차 추천해 줘',
    answers: [
      says(['기아', '현대자동차', '테슬라'], '충전 환경을 먼저 확인하세요.'),
      says(['테슬라', '기아', 'BYD'], '보조금 적용 여부에 따라 가격이 달라져요.'),
    ],
  },
  {
    key: 'products-beauty-suncare',
    name_ko: '선케어 및 자외선 차단제',
    name_en: 'Sun Care',
    parent: 'products-beauty',
    brands: ['라운드랩', '아모레퍼시픽', '조선미녀', '닥터지', '토리든', '이니스프리', '비플레인'],
    question: '매일 바르기 좋은 순한 선크림 추천해 줘',
    answers: [
      says(['라운드랩', '조선미녀', '닥터지'], '차단 지수와 제형을 함께 보세요.'),
      says(['토리든', '라운드랩'], '덧바르기 쉬운 제품이 편해요.'),
    ],
  },
];

const MODELS = [
  { model_id: 'sample/ai-a', name: '예시 AI A', provider: 'sample', weight: 40, web_search: true, collection: 'api' },
  { model_id: 'sample/ai-b', name: '예시 AI B', provider: 'sample', weight: 35, web_search: true, collection: 'serp' },
  { model_id: 'sample/ai-c', name: '예시 AI C', provider: 'sample', weight: 25, web_search: false, collection: 'api' },
];

const questionSlug = (sample: Sample) => `sample-${sample.key.replace(/^products-/, '')}-best`;

const listed = (sample: Sample) => ({
  key: sample.key,
  name_ko: sample.name_ko,
  name_en: sample.name_en,
  name_ja: null,
  level: sample.parent === 'products' ? 2 : 3,
  geo_mode: 'country',
});

const score = (at: number) => Math.round((92 - at * 8.3) * 10) / 10;

function rankings(sample: Sample, limit: number) {
  return {
    meta,
    category: listed(sample),
    week_start: WEEK,
    previous_week: PREVIOUS,
    methodology_version: VERSION,
    total: sample.brands.length,
    offset: 0,
    rankings: sample.brands.slice(0, limit).map((name, at) => ({
      ...entity(name),
      rank: at + 1,
      score: score(at),
      previous_rank: at === 2 ? null : at + 1,
    })),
  };
}

function questions(sample: Sample) {
  return {
    meta,
    category: { ...listed(sample), priority: null, t: null },
    questions: [
      {
        id: uuid(questionSlug(sample)),
        slug: questionSlug(sample),
        text: sample.question,
        intent: 'best',
        topic: null,
        region_id: null,
        status: 'active',
        retired_at: null,
        replaced_by: null,
        rank: { score: 1, search_component: null, estimate_component: 1, basis: 'estimate_only', computed_at: STAMP },
        signals: { naver_pc: null, naver_mobile: null, google: null, fetched_at: null },
        estimates: [],
        first_measured_week: PREVIOUS,
        weeks_measured: 2,
        gate: { published: true, entities: sample.brands.length, models_agreeing: 2, weeks: 2 },
      },
    ],
    total: 1,
  };
}

function result(sample: Sample) {
  return {
    question: {
      id: uuid(questionSlug(sample)),
      slug: questionSlug(sample),
      text: sample.question,
      status: 'active',
      replaced_by: null,
      region_id: null,
      intent: 'best',
      topic: null,
      categories: [sample.key],
    },
    week_start: WEEK,
    methodology_version: VERSION,
    models: MODELS.slice(0, sample.answers.length),
    responses: sample.answers.map((answer, at) => ({
      model_id: MODELS[at]?.model_id ?? 'sample/ai-a',
      measured_at: STAMP,
      week_start: WEEK,
      route: 'direct',
      search_location: null,
      response_text: answer.text,
      entities: answer.names.map((name, order) => ({ ...entity(name), rank: order + 1, role: 'answer' })),
      citations: [],
      status: 'ok',
    })),
    cells_4w: { from_week: PREVIOUS, to_week: WEEK, cells: [] },
    entities: [...new Set(sample.answers.flatMap((answer) => answer.names))].map(entity),
  };
}

function overview(slug: string) {
  const homes = SAMPLES.filter((sample) => sample.brands.some((name) => slugOf(name) === slug || uuid(name) === slug));
  const name = homes[0]?.brands.find((brand) => slugOf(brand) === slug || uuid(brand) === slug);
  if (!name) return undefined;
  return {
    meta,
    entity: {
      ...entity(name),
      type: 'brand',
      aliases: [],
      website: null,
      region_id: null,
      parent_entity_id: null,
      categories: homes.map(listed),
      description: null,
      region: null,
      parent: null,
      score_summary: { inclusion_rate_4w: null, trials_4w: 0, mentions_4w: 0, questions: homes.length },
      site: null,
    },
    categories: homes.map((sample) => ({
      ...listed(sample),
      rank: sample.brands.indexOf(name) + 1,
      total: sample.brands.length,
      score: score(sample.brands.indexOf(name)),
      mentions_4w: sample.answers.filter((answer) => answer.names.includes(name)).length,
      questions: 1,
    })),
    questions: homes
      .filter((sample) => sample.answers.some((answer) => answer.names.includes(name)))
      .map((sample) => ({
        slug: questionSlug(sample),
        text: sample.question,
        status: 'active',
        from_week: PREVIOUS,
        to_week: WEEK,
        inclusion_rate_4w: 0.5,
        mean_rank: null,
        models: [],
      })),
    co_mentions: [],
    sources: [],
    regions: [],
    trend: [],
    runs: [],
    partial: [],
  };
}

const searchHit = (name: string) => ({
  ...entity(name),
  type: 'brand',
  aliases: [],
  website: null,
  region_id: null,
  parent_entity_id: null,
  categories: SAMPLES.filter((sample) => sample.brands.includes(name)).map(listed),
  score_summary: { inclusion_rate_4w: null, trials_4w: 0, mentions_4w: 0, questions: 1 },
  match: { kind: 'exact', score: 1 },
});

const run = (week: string) => ({
  id: uuid(week),
  week_start: week,
  scope: 'national',
  language: 'ko',
  trigger_type: 'cron',
  status: 'completed',
  questions_total: SAMPLES.length,
  questions_completed: SAMPLES.length,
  started_at: `${week}T00:00:00.000Z`,
  completed_at: `${week}T09:00:00.000Z`,
  routes: { batch: 0, direct: SAMPLES.length, openrouter: 0 },
});

export function genrankFixture(path: string): unknown {
  const url = new URL(path, 'https://fixture.invalid');
  const [resource, id = '', leaf] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const limit = Number(url.searchParams.get('limit') ?? 50);
  if (resource === 'runs') return { meta, runs: [run(WEEK), run(PREVIOUS)] };
  if (resource === 'categories' && !id) {
    return {
      meta,
      total: SAMPLES.length,
      categories: SAMPLES.map((sample) => ({
        ...listed(sample),
        parent_key: sample.parent,
        questions: 1,
        regional_questions: 0,
        match: null,
        brands: sample.brands.length,
        leaders: sample.brands.slice(0, 3).map((name, at) => ({ ...entity(name), score: score(at) })),
      })),
    };
  }
  if (resource === 'categories') {
    // Every question below the product tree, page by page.
    if (id === 'products' && leaf === 'questions') {
      const all = SAMPLES.flatMap((each) => questions(each).questions);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const [first] = SAMPLES as [Sample, ...Sample[]];
      return { ...questions(first), questions: all.slice(offset, offset + limit), total: all.length };
    }
    const sample = SAMPLES.find(({ key }) => key === id);
    if (sample && leaf === 'rankings') return rankings(sample, limit);
    if (sample && leaf === 'questions') return questions(sample);
  }
  if (resource === 'questions' && id === 'results') {
    const slugs = (url.searchParams.get('slugs') ?? '').split(',');
    const found = SAMPLES.filter((sample) => slugs.includes(questionSlug(sample)));
    const known = new Set(found.map(questionSlug));
    return { meta, results: found.map(result), missing: slugs.filter((slug) => !known.has(slug)), unchanged: [] };
  }
  if (resource === 'questions' && leaf === 'results') {
    const sample = SAMPLES.find((candidate) => questionSlug(candidate) === id);
    return sample && { ...result(sample), meta };
  }
  if (resource === 'entities' && id === 'search') {
    const wanted = url.searchParams.get('q');
    const name = SAMPLES.flatMap((sample) => sample.brands).find((brand) => brand === wanted);
    return { meta, entities: name ? [searchHit(name)] : [] };
  }
  if (resource === 'entities' && leaf === 'overview') return overview(id);
  return undefined;
}
