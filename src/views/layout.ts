import { genrankHome, weekLabel } from '../genrank/links.ts';
import { latestWeek } from '../weeks.ts';
import { html, Raw } from './html.ts';
import { DISCLAIMER, dotted, folded, icon } from './parts.ts';

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  og: string;
  /** Keeps missing, thin and personal pages out of search results. */
  hidden?: boolean;
}

export interface Frame {
  origin: string;
  sample: boolean;
  collectedAt: string;
  edition: { week: string; methodology: string | null } | null;
}

const PRETENDARD =
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css';

export function page(frame: Frame, meta: PageMeta, body: Raw): string {
  const url = frame.origin + meta.path;
  const alt = `리콜 봉투 공유 카드: ${meta.title.replace(' | 리콜 봉투', '')}`;
  return `<!doctype html>\n${html`<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${meta.title}</title>
<meta name="description" content="${meta.description}">
${meta.hidden ? html`<meta name="robots" content="noindex, nofollow">` : html`<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow">`}
<meta name="theme-color" content="#F2F4F6">
<meta property="og:type" content="website">
<meta property="og:site_name" content="리콜 봉투">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${meta.title}">
<meta property="og:description" content="${meta.description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${frame.origin}${meta.og}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${meta.title}">
<meta name="twitter:description" content="${meta.description}">
<meta name="twitter:image" content="${frame.origin}${meta.og}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/rss+xml" title="리콜 봉투 주간 기록" href="/week/rss.xml">
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="${PRETENDARD}">
<link rel="stylesheet" href="/styles.css">
<script src="/app.js" type="module"></script>
</head>
<body>
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="masthead">
  <a class="wordmark" href="/">${icon.mark}리콜 봉투</a>
  <nav aria-label="주 메뉴">
    <a href="/box">보관함<span class="count" data-box-count></span></a>
    <a href="/week/${latestWeek.week}">주간 기록</a>
    <a href="/#sources-drawer" data-open="sources-drawer">출처</a>
  </nav>
</header>
${frame.sample ? html`<p class="sample" role="note"><strong>예시 화면</strong>AI 순위·답변은 예시, 정부 공표는 실제예요.</p>` : null}
<main id="main">
${body}
</main>
<footer>
  <p><a href="${genrankHome}" target="_blank" rel="noopener noreferrer">출처: GenRank.com</a> · <a href="https://www.consumer.go.kr/" target="_blank" rel="noopener">소비자24</a> · <a href="https://www.safetykorea.kr/" target="_blank" rel="noopener">국가기술표준원</a> · <a href="https://www.foodsafetykorea.go.kr/" target="_blank" rel="noopener">식품안전나라</a></p>
  ${folded('측정 주와 읽는 법', html`
    <p>${DISCLAIMER}</p>
    <p>GenRank 순위는 AI 답변에 이름이 나온 빈도이고, 품질이나 판매 순위가 아니에요.</p>
    ${frame.edition ? html`<p>GenRank 측정 주 ${weekLabel(frame.edition.week)}${frame.edition.methodology ? `, 측정 방법 ${frame.edition.methodology}판` : ''}.</p>` : null}
    <p>정부 공표 수집일 <time datetime="${frame.collectedAt}">${dotted(frame.collectedAt.slice(0, 10))}</time>. 그 뒤에 나온 공표는 각 원문 사이트에서 확인하세요.</p>`, { kind: 'foot-more' })}
</footer>
<p class="toast" role="status" data-toast hidden></p>
<dialog class="scanner" data-scanner aria-labelledby="scanner-title">
  <h2 id="scanner-title">바코드나 모델명을 읽을게요</h2>
  <video playsinline muted data-scanner-video></video>
  <img alt="찍은 라벨 사진" hidden data-label-photo>
  <p data-scanner-message aria-live="polite">카메라를 준비하고 있어요.</p>
  <ul class="codes" data-label-codes></ul>
  <div data-label-typing hidden>
    <label for="label-text">사진 속 모델명이나 번호</label>
    <input id="label-text" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="보이는 글자를 옮겨 적으세요">
  </div>
  <label class="button button-line photo-button">${icon.photo}라벨 사진으로 찾기<input class="visually-hidden" type="file" accept="image/*" capture="environment" data-label-file></label>
  <button class="button button-line" type="button" data-scanner-close>닫고 직접 입력하기</button>
</dialog>
</body>
</html>`}`;
}
