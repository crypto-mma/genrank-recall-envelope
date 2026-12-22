import type { RecallCategory } from './types.ts';

interface BrandGroup {
  key: string;
  label: string;
  names: string[];
  /** Short names that only mean this brand inside one category: 현대 is a car on a vehicle notice, not elsewhere. */
  scoped?: Partial<Record<RecallCategory, string[]>>;
}

const group = (key: string, label: string, names: string[], scoped?: BrandGroup['scoped']): BrandGroup =>
  scoped ? { key, label, names, scoped } : { key, label, names };

export const BRAND_GROUPS: BrandGroup[] = [
  group('samsung', '삼성전자', ['삼성전자', '삼성', 'samsung', 'samsungelectronics']),
  group('lg', 'LG전자', ['LG전자', '엘지전자', 'LG', '엘지', 'lgelectronics']),
  group('lg-hnh', 'LG생활건강', ['LG생활건강', '엘지생활건강', 'lghnh']),
  group('dyson', '다이슨', ['다이슨', 'dyson', '다이슨코리아']),
  group('cuckoo', '쿠쿠', ['쿠쿠', 'cuckoo', '쿠쿠전자', '쿠쿠홈시스']),
  group('cuchen', '쿠첸', ['쿠첸', 'cuchen']),
  group('philips', '필립스', ['필립스', 'philips', '필립스코리아', '필립스생활가전코리아', '필립스전자']),
  group('amorepacific', '아모레퍼시픽', ['아모레퍼시픽', 'amorepacific', '아모레']),
  group('innisfree', '이니스프리', ['이니스프리', 'innisfree']),
  group('ottogi', '오뚜기', ['오뚜기', 'ottogi', '오뚜기라면', '오뚜기냉동식품']),
  group('nongshim', '농심', ['농심', 'nongshim', '농심태경']),
  group('cj', 'CJ제일제당', ['CJ제일제당', '씨제이제일제당', 'cj', '씨제이', 'cjcheiljedang']),
  group('dongwon', '동원', ['동원', '동원F&B', '동원에프앤비', 'dongwon', '동원산업', '동원홈푸드']),
  group('sajo', '사조대림', ['사조대림', '사조', '대림선', '사조산업', '사조오양']),
  group('monggo', '몽고식품', ['몽고식품', '몽고간장', '몽고']),
  group('obok', '오복식품', ['오복식품', '오복간장', '오복']),
  group('koreaeundan', '고려은단', ['고려은단', '고려은단헬스케어', 'koreaeundan']),
  group('lalasweet', '라라스윗', ['라라스윗', 'lalasweet']),
  group('emart', '이마트', ['이마트', 'emart']),
  // Ranked on its own, and no notice names it: a notice on 이마트 alone does not say it was this label's product.
  group('no-brand', '노브랜드', ['노브랜드', 'nobrand']),
  group('costco', '코스트코', ['코스트코', 'costco', '코스트코코리아']),
  group('starbucks', '스타벅스', ['스타벅스', 'starbucks', '스타벅스코리아', '에스씨케이컴퍼니']),
  group('apple', '애플', ['애플', 'apple', '애플코리아']),
  group('meta', 'Meta', ['메타플랫폼스', 'metaplatforms'], { appliances: ['Meta', '메타'] }),
  group('xiaomi', '샤오미', ['샤오미', 'xiaomi', '샤오미코리아', '샤오미테크놀로지코리아']),
  group('smartmi', '스마트미', ['스마트미', 'smartmi']),
  group('balmuda', '발뮤다', ['발뮤다', 'balmuda', '발뮤다코리아']),
  group('coway', '코웨이', ['코웨이', 'coway', '웅진코웨이']),
  group('winix', '위닉스', ['위닉스', 'winix']),
  group('shinil', '신일전자', ['신일전자', '신일산업', 'shinil'], { appliances: ['신일'] }),
  group('tefal', '테팔', ['테팔', 'tefal', '그룹세브코리아']),
  group('ninja', '닌자', ['sharkninja', '샤크닌자', '샤크닌자코리아'], { appliances: ['닌자', 'ninja'] }),
  group('anker', '앤커', ['앤커', 'anker', '앤커이노베이션', '사운드코어', 'soundcore', '앤커이노베이션스코리아']),
  group('belkin', '벨킨', ['벨킨', 'belkin', '벨킨코리아', '벨킨인터내셔널']),
  group('bose', '보스', ['bose', '보스코리아'], { appliances: ['보스'] }),
  group('benq', '벤큐', ['벤큐', 'benq', '벤큐코리아']),
  group('therabody', '테라바디', ['테라바디', 'therabody', '테라건', 'theragun', '테라바디코리아']),
  group('zespa', '제스파', ['제스파', 'zespa']),
  group('pulio', '풀리오', ['풀리오', 'pulio']),
  group('hanil-medical', '한일의료기', ['한일의료기']),
  group('hyundai-livart', '현대리바트', ['현대리바트', '리바트', 'livart']),
  group('hyundai-electric', '현대일렉트릭', ['현대일렉트릭']),
  group('muji', '무인양품', ['무인양품', 'muji']),
  group('zara-home', '자라홈', ['자라홈', 'zarahome']),
  group('ikea', '이케아', ['이케아', 'ikea', '이케아코리아']),
  group('modern-house', '모던하우스', ['모던하우스', 'modernhouse']),
  group('fila', '휠라', ['휠라', 'fila', '휠라코리아', '휠라키즈']),
  group('stokke', '스토케', ['스토케', 'stokke', '스토케코리아']),
  group('bugaboo', '부가부', ['부가부', 'bugaboo', '부가부코리아']),
  group('joolz', '줄즈', ['줄즈', 'joolz']),
  group('decathlon', '데카트론', ['데카트론', 'decathlon', '데카트론코리아']),
  group('brompton', '브롬톤', ['브롬톤', 'brompton', '브롬톤바이시클코리아']),
  group('snowpeak', '스노우피크', ['스노우피크', 'snowpeak', '스노우피크코리아']),
  group('yuhan', '유한양행', ['유한양행', 'yuhan']),
  group('hyundai', '현대자동차', ['현대자동차', '현대차', 'hyundaimotor', 'hyundaimotorcompany'], {
    mobility: ['현대', 'hyundai'],
  }),
  group('genesis', '제네시스', ['제네시스모터'], { mobility: ['제네시스', 'genesis'] }),
  group('kia', '기아', ['기아자동차', 'kia', '기아'], { mobility: ['기아'] }),
  group('bmw', 'BMW', ['BMW', '비엠더블유', '비엠더블유코리아']),
  group('mercedes-benz', '메르세데스-벤츠', ['메르세데스벤츠', '벤츠', 'mercedesbenz', 'benz', '메르세데스벤츠코리아']),
  group('tesla', '테슬라', ['테슬라', 'tesla', '테슬라코리아']),
  group('volvo', '볼보', ['볼보자동차', '볼보자동차코리아', '볼보카코리아', 'volvo', 'volvocars'], { mobility: ['볼보'] }),
  group('audi', '아우디', ['아우디', 'audi', '아우디코리아']),
  group('volkswagen', '폭스바겐', ['폭스바겐', 'volkswagen', 'vw', '폭스바겐코리아']),
  group('porsche', '포르쉐', ['포르쉐', 'porsche', '포르쉐코리아']),
  group('toyota', '토요타', ['토요타', '도요타', 'toyota', '한국토요타자동차', '한국도요타자동차']),
  group('lexus', '렉서스', ['렉서스', 'lexus']),
  group('honda', '혼다', ['혼다', 'honda', '혼다코리아']),
  // 에프엘오토 is the name Ford's Korean importer took; its notices say "에프엘오토(구.포드)".
  group('ford', '포드', ['포드', 'ford', '포드세일즈서비스코리아', '포드코리아', '에프엘오토', '에프엘오토코리아']),
  group('lincoln', '링컨', ['링컨', 'lincoln']),
  group('mini', '미니', ['미니쿠퍼', 'minicooper', 'bmwmini'], { mobility: ['미니', 'mini'] }),
  group('peugeot', '푸조', ['푸조', 'peugeot']),
  group('jaguar', '재규어', ['재규어', 'jaguar']),
  group('cadillac', '캐딜락', ['캐딜락', 'cadillac']),
  group('gmc', 'GMC', ['GMC']),
  group('harley-davidson', '할리데이비슨', ['할리데이비슨', 'harleydavidson', '기흥모터스']),
  group('mclaren', '맥라렌', ['맥라렌', 'mclaren']),
  group('aston-martin', '애스턴마틴', ['애스턴마틴', 'astonmartin']),
  group('ferrari', '페라리', ['페라리', 'ferrari']),
  group('dodge', '닷지', ['닷지', 'dodge']),
  group('ktm', 'KTM', ['KTM']),
  group('triumph', '트라이엄프', ['트라이엄프']),
  group('yamaha', '야마하', ['야마하', 'yamaha']),
  group('jeep', '지프', ['지프', 'jeep', '짚']),
  group('chevrolet', '쉐보레', ['쉐보레', 'chevrolet', '한국지엠', '한국GM', 'gmkorea']),
  group('renault', '르노코리아', ['르노코리아', '르노', 'renault', '르노삼성', '르노코리아자동차']),
  group('kg-mobility', 'KG모빌리티', ['KG모빌리티', '케이지모빌리티', '쌍용자동차', '쌍용', 'kgmobility', 'kgm']),
  group('land-rover', '랜드로버', ['랜드로버', 'landrover']),
  group('polestar', '폴스타', ['폴스타', 'polestar', '폴스타오토모티브', '폴스타오토모티브코리아']),
  group('samchuly', '삼천리자전거', ['삼천리자전거', '삼천리']),
  group('alton', '알톤', ['알톤', '알톤스포츠', 'alton']),
  group('qualisports', '퀄리스포츠', ['퀄리스포츠', 'qualisports', '퀄리스포츠코리아']),
  group('specialized', '스페셜라이즈드', ['스페셜라이즈드', 'specialized', '스페셜라이즈드코리아']),
  group('rincle', '린클', ['린클', '비앤테크']),
  group('abko', '앱코', ['앱코', 'abko']),
  group('oa', '오아', ['오아']),
  group('aromatica', '아로마티카', ['아로마티카', 'aromatica']),
  group('sidiz', '시디즈', ['시디즈', 'sidiz']),
  group('agabang', '아가방', ['아가방', '아가방앤컴퍼니']),
  group('faber-castell', '파버카스텔', ['파버카스텔', 'Faber-Castell']),
  group('chong-kun-dang', '종근당', ['종근당']),
  group('dongkook', '동국제약', ['동국제약']),
  group('byd', 'BYD', ['BYD', '비와이디', '비와이디코리아', 'bydkorea']),
];

const LEGAL_FORM =
  /농업회사법인|어업회사법인|영농조합법인|영어조합법인|유한책임회사|주식회사|유한회사|협동조합|\(\s*[주유합]\s*\)|㈜|㈐|^\s*주\)|\b(?:co\.?,?\s*ltd|inc|corp|llc|gmbh|limited)\b\.?/giu;
const PLACEHOLDERS = new Set(['', '없음', '해당없음', 'na', '미상', '확인불가', '확인중', '기타', '무', '미표기', '모름', '알수없음']);
const LOCATION = /(?:시|군|구|도|공장|지점|읍|면)$/u;

/** Lower-case letters, digits and Hangul only, with company legal forms removed. */
export function squash(name: string): string {
  return name
    .normalize('NFKC')
    .replace(LEGAL_FORM, ' ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

const GLOBAL = new Map<string, string>();
const SCOPED = new Map<string, string>();
const LABELS = new Map<string, string>();
for (const { key, label, names, scoped } of BRAND_GROUPS) {
  LABELS.set(key, label);
  for (const name of [key, ...names]) GLOBAL.set(squash(name), key);
  for (const [category, short] of Object.entries(scoped ?? {})) {
    for (const name of short) {
      SCOPED.set(`${category}:${squash(name)}`, key);
      if (GLOBAL.get(squash(name)) === key && squash(name) !== squash(names[0] ?? '')) GLOBAL.delete(squash(name));
    }
  }
}

/** Every written form of a known brand, longest first, for finding names inside a sentence. */
export const BRAND_NAMES: [name: string, key: string, scope: RecallCategory | null][] = BRAND_GROUPS.flatMap(({ key, label, names, scoped }) => [
  ...new Set([label, ...names, ...Object.values(scoped ?? {}).flat()]),
].map((name): [string, string, RecallCategory | null] => {
  const scope = Object.entries(scoped ?? {}).find(([, short]) => short.includes(name) && canonical(squash(name)) !== key)?.[0];
  return [name.toLowerCase(), key, (scope as RecallCategory | undefined) ?? null];
})).sort((a, b) => b[0].length - a[0].length);

/** How GenRank usually writes a brand in its address. */
export const entitySlug = (label: string) => label.toLowerCase().replace(/\s+/g, '-');

/** True for 앤커 or Anker (앤커), false for 앤커 나노 시리즈: a search by name also returns a brand's products. */
export function isBrandItself(name: string, key: string): boolean {
  const names = [name.replace(/\([^)]*\)/g, ' '), ...[...name.matchAll(/\(([^)]*)\)/g)].map((match) => match[1] ?? '')];
  // Short names such as 기아 are read per category elsewhere, so the label itself is accepted too.
  const label = squash(brandLabel(key) ?? key);
  return names.map(squash).filter(Boolean).every((part) => part === label || canonical(part) === key);
}

/** Shops are named on notices as sellers of other companies' goods, which says nothing about the shop as a ranked brand. */
export const SHOPS = new Set(['쿠팡', 'emart', 'costco']);

export const brandLabel = (key: string): string | undefined => LABELS.get(key);

export function canonical(squashed: string, category?: RecallCategory): string {
  const known = (name: string) => (category && SCOPED.get(`${category}:${name}`)) ?? GLOBAL.get(name);
  return known(squashed) ?? known(squashed.replace(/(?:코리아|korea)$/u, '')) ?? squashed;
}

/** GenRank writes some models in English; notices use the Korean name. */
const KOREAN_MODEL: [RegExp, string][] = [
  [/palisade/giu, '팰리세이드'],
  [/santa\s?fe/giu, '싼타페'],
  [/hybrid/giu, '하이브리드'],
];

/** What is left of a ranked name once its brand is taken off: 기아 EV3 gives EV3, 이케아 gives nothing. */
export function productOf(name: string, category?: RecallCategory, known: string[] = []): string {
  const words = name.normalize('NFKC').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/);
  for (let count = Math.min(3, words.length); count >= 1; count--) {
    const key = canonical(squash(words.slice(0, count).join(' ')), category);
    if (!LABELS.has(key) && !known.includes(key)) continue;
    return KOREAN_MODEL.reduce((text, [english, korean]) => text.replace(english, korean), words.slice(count).join(' '));
  }
  return '';
}

/** Splits "제스파(ZESPA)" or "[수입/판매] A, B" into the separate names it carries. */
function namesIn(raw: string): string[] {
  const plain = raw.normalize('NFKC').replace(LEGAL_FORM, ' ').replace(/\[[^\]]*(?:제조|판매|수입)[^\]]*\]/g, ',');
  const inside = [...plain.matchAll(/[([]([^)\]]+)[)\]]/g)].map((match) => match[1] ?? '').filter((name) => !LOCATION.test(name.trim()));
  const outside = plain.replace(/[([][^)\]]*[)\]]/g, ' ');
  return [...outside.split(/[,/;·\n]/), ...inside.flatMap((name) => name.split(/[,/;]/))];
}

/** Keys for the party a notice names. Whole names only, so 신일제약 never becomes 신일전자. */
export function brandKeys(raw: string, category?: RecallCategory): string[] {
  const keys = namesIn(raw)
    .map(squash)
    .filter((name) => name.length >= 2 && !/^법무법인|^법률사무소|대리인/u.test(name) && !PLACEHOLDERS.has(name) && !/^\d+$/.test(name))
    .map((name) => canonical(name, category));
  return [...new Set(keys)];
}

/** Importers file for several marques, or under their own name; the vehicle says which marque a shopper would look up. */
const MARQUES: [importer: RegExp, vehicle: RegExp, key: string][] = [
  [/에프엘오토|포드/, /^(?:Navigator|Nautil|Aviat|Corsair|MK[CXZ])/i, 'lincoln'],
  [/스텔란티스/, /^(?:짚|지프|jeep)/i, 'jeep'],
  [/스텔란티스/, /^(?:Peugeot|e-)?\s*\d0+8\b/i, 'peugeot'],
  [/재규어/, /^(?:재규어|[EFI]-PACE|X[EFJ]\b|F-TYPE)/i, 'jaguar'],
  [/재규어/, /레인지로버|디스커버리|디펜더/, 'land-rover'],
  [/폭스바겐그룹/, /^(?:R?S?[AQ]\d|e.tron)/i, 'audi'],
  [/폭스바겐그룹/, /^(?:Jetta|Tiguan|Golf|Atlas|Touareg|Arteon|ID\.)/i, 'volkswagen'],
  [/토요타/, /^(?:렉서스|RC-F|[EILNRU][SXCZM]\s?\d{3})/i, 'lexus'],
  [/현대/, /^(?:G[789]0|GV\d0)/, 'genesis'],
  [/비엠더블유/, /^MINI\b/i, 'mini'],
  [/지엠/, /^(?:리릭|비스틱|에스컬레이드|CT\d|XT\d)/, 'cadillac'],
  [/지엠/, /^(?:캐니언|시에라)/, 'gmc'],
  [/브리타니아/, /^McLaren/i, 'mclaren'],
  [/브리타니아/, /^(?:DBX|DB\d|Vantage)/i, 'aston-martin'],
  [/에프엠케이/, /^페라리/, 'ferrari'],
  [/차봇/, /^닷지/, 'dodge'],
  [/스포츠모터(?:사이클|싸이클)/, /\bDUKE\b/i, 'ktm'],
  [/바이크코리아/, /^Bonneville/i, 'triumph'],
  [/한국모터트레이딩/, /XMAX/i, 'yamaha'],
];

export const marqueOf = (importer: string, vehicle: string): string | undefined =>
  MARQUES.find(([filed, model]) => filed.test(importer) && model.test(vehicle))?.[2];

const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

/** Known brands written inside a longer text such as a product name. Two-letter names need a boundary on both sides. */
export function brandsMentioned(text: string, category?: RecallCategory): string[] {
  const haystack = text.normalize('NFKC').toLowerCase();
  const found = new Set<string>();
  const scan = (name: string, key: string) => {
    for (let at = haystack.indexOf(name); at >= 0; at = haystack.indexOf(name, at + 1)) {
      const open = !isWord(haystack[at - 1]);
      const closed = !isWord(haystack[at + name.length]);
      const longHangul = name.length >= 3 && /^[가-힣]+$/u.test(name);
      if (open && (closed || longHangul)) found.add(key);
    }
  };
  for (const [name, key] of GLOBAL) scan(name, key);
  for (const [scopedName, key] of SCOPED) {
    const [scope, name] = scopedName.split(':');
    if (scope === category && name) scan(name, key);
  }
  return [...found];
}

/** The known brand a product name opens with, as in 라라스윗 저당 단팥바 made by a contract manufacturer. */
export const leadingBrand = (product: string, category?: RecallCategory): string | undefined =>
  entityKeys(product, [], category).find((key) => LABELS.has(key));

/** Keys for a GenRank entity, which may be a brand (기아) or one of its products (기아 K3). */
export function entityKeys(name: string, aliases: string[] = [], category?: RecallCategory): string[] {
  const keys = new Set([name, ...aliases].flatMap((value) => brandKeys(value, category)));
  const words = name.normalize('NFKC').split(/\s+/);
  for (let count = Math.min(3, words.length - 1); count >= 1; count--) {
    const lead = squash(words.slice(0, count).join(' '));
    const key = (category && SCOPED.get(`${category}:${lead}`)) ?? GLOBAL.get(lead);
    if (key) keys.add(key);
  }
  return [...keys];
}
