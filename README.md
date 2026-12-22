# 리콜 봉투

결제 전, AI가 추천한 브랜드의 정부 리콜·회수 기록을 10초 만에 대조하는 Cloudflare Workers 앱입니다.

**현재 상태 (2026-12-22):** 정부 공표 3,507건(2024-01-01~2026-12-22)은 실제 수집본입니다. GenRank는 키 발급 전이라 실제 호출을 한 번도 하지 않았고, 로컬 화면의 순위와 AI 답변은 예시라고 화면에 표시합니다. 키를 넣으면 코드 수정 없이 실제 값으로 바뀝니다.

| # | 조건 | 구현 위치 |
|---|---|---|
| | **검색 노출 (10점)** | |
| 1 | 모든 화면이 첫 200 응답에 본문까지 담긴 HTML | [`src/index.ts:48`](src/index.ts#L48) [`tests/pages.test.mjs:26`](tests/pages.test.mjs#L26) |
| 2 | 화면마다 다른 제목·설명·대표 이미지 | [`src/views/layout.ts:28`](src/views/layout.ts#L28) [`tests/pages.test.mjs:32`](tests/pages.test.mjs#L32) |
| 3 | `/sitemap.xml`에 공표·브랜드·카테고리·질문 주소 | [`src/index.ts:250`](src/index.ts#L250) |
| 4 | `/robots.txt` 전체 허용, 색인 차단 표기 없음 | [`src/index.ts:356`](src/index.ts#L356) |
| 5 | 모든 화면에 1200x630 PNG 공유 이미지 `/og/:kind/:slug.png` | [`src/views/layout.ts:40`](src/views/layout.ts#L40) [`src/og.ts:7`](src/og.ts#L7) [`scripts/generate_og_pngs.mjs:30`](scripts/generate_og_pngs.mjs#L30) |
| | **GenRank 연결 (10점)** | |
| 6 | 순위·브랜드·질문 옆에 해당 `/ko-kr/` 원본 링크와 측정 주 | [`src/views/parts.ts:34`](src/views/parts.ts#L34) [`src/genrank/links.ts:9`](src/genrank/links.ts#L9) |
| 7 | API 키는 서버에서만 사용 | [`src/genrank/client.ts:179`](src/genrank/client.ts#L179) [`tests/genrank.test.mjs:61`](tests/genrank.test.mjs#L61) |
| 8 | `/runs`의 완료 주차로 묶은 Cache API + KV 캐시 | [`src/genrank/client.ts:123`](src/genrank/client.ts#L123) [`src/genrank/store.ts:9`](src/genrank/store.ts#L9) |
| 9 | ETag 304, `X-GenRank-Stale`, 301 병합, 410 종료 처리 | [`src/genrank/client.ts:175`](src/genrank/client.ts#L175) |
| 10 | 비어 있음·느림·오류를 화면에 문장으로 표시 | [`src/views/parts.ts:40`](src/views/parts.ts#L40) |
| | **사용자의 다음 행동 (5점)** | |
| 11 | 모델명·제조번호·바코드 대조기 | [`src/recalls/match.ts:93`](src/recalls/match.ts#L93) [`src/views/parts.ts:92`](src/views/parts.ts#L92) |
| 12 | 공표 원문 열기, 교환·환불 문의 문구 복사 | [`src/views/parts.ts:103`](src/views/parts.ts#L103) [`public/app.js:67`](public/app.js#L67) |
| 13 | 같은 카테고리에서 공표 0건인 추천 브랜드 | [`src/index.ts:177`](src/index.ts#L177) [`src/views/pages.ts:125`](src/views/pages.ts#L125) |
| 14 | 내 집 보관함과 재방문 때 새 공표 확인 | [`public/app.js:91`](public/app.js#L91) [`public/app.js:159`](public/app.js#L159) |
| 15 | 실제 공표로 채운 첫 화면 예시 4개 | [`src/views/home.ts:16`](src/views/home.ts#L16) |
| 16 | 카메라 바코드 스캔, 안 되면 직접 입력 안내 | [`public/app.js:188`](public/app.js#L188) |
| | **데이터와 공정성** | |
| 17 | 정부 포털에서 읽은 실제 공표 **3,507건** | [`data/recalls-snapshot.json`](data/recalls-snapshot.json) [`tests/recalls.test.mjs:14`](tests/recalls.test.mjs#L14) |
| 18 | 자발적 시정·강제 회수·행정처분 구분, 원문 표기도 함께 | [`src/recalls/normalize.ts:47`](src/recalls/normalize.ts#L47) |
| 19 | 다른 회사 호환품을 브랜드 건수에서 제외 | [`src/recalls/brands.ts:188`](src/recalls/brands.ts#L188) [`tests/recalls.test.mjs:95`](tests/recalls.test.mjs#L95) |
| 20 | 브랜드 전체 평가가 아니라는 안내를 모든 결과에 고정 | [`src/views/parts.ts:7`](src/views/parts.ts#L7) |
| 21 | AI 답변 원문과 공표를 나란히 대조 | [`src/views/pages.ts:296`](src/views/pages.ts#L296) [`src/recalls/match.ts:161`](src/recalls/match.ts#L161) |
| | **화면과 재현성** | |
| 22 | 375px·1280px에서 가로 넘침 0px, 콘솔 오류 0건 | [`scripts/capture_responsive.mjs:13`](scripts/capture_responsive.mjs#L13) |
| 23 | 외부 통신 없는 시험과 `--dry-run` | [`tests/`](tests) [`scripts/match_recalls.mjs:22`](scripts/match_recalls.mjs#L22) |
| 24 | 저장소 전체와 커밋 문구 위생 검사 | [`scripts/hygiene.mjs:14`](scripts/hygiene.mjs#L14) |

반응형 CSS: [`public/styles.css:218-222`](public/styles.css#L218-L222), [`public/styles.css:225-231`](public/styles.css#L225-L231), [`public/styles.css:234-291`](public/styles.css#L234-L291)

| 375x812 | 1280x800 |
|---|---|
| <img src="docs/screenshots/mobile-375.png" width="250" alt="375px 첫 화면"> | <img src="docs/screenshots/desktop-1280.png" width="560" alt="1280px 첫 화면"> |

[모델명 대조 화면](docs/screenshots/recall-detail-desktop.png) · [AI 답변과 공표 비교 화면](docs/screenshots/question-compare-desktop.png) · [공유 이미지 예시](public/og/page/home.png)

실행: `npm install` 뒤 `make test`, `npm run dev`(http://localhost:8787). 표의 24개 조건은 제작 요건에서 뽑은 목록이며 채점 결과가 아닙니다.

## GenRank API v2

모두 `language=ko`로 읽고, 완료된 주차마다 한 번만 요청합니다.

| 경로 | 쓰는 곳 |
|---|---|
| `GET /runs` | 최신 완료 주차, 캐시 기준 |
| `GET /categories` | 첫 화면의 카테고리와 상위 브랜드 |
| `GET /categories/{key}/rankings` | 카테고리 대조표, 공표 0건 브랜드 |
| `GET /categories/{key}/questions` | 카테고리별 질문, 사이트맵 |
| `GET /questions/results` | 카테고리 질문 3개의 답변 원문 |
| `GET /questions/{slug}/results` | 답변과 공표를 나란히 보는 화면 |
| `GET /entities/{slug}/overview` | 브랜드의 카테고리별 순위 |
| `GET /entities/search` | 우리 표기와 GenRank 주소가 다를 때 |

예시 응답은 공식 OpenAPI 3.1.0 파일의 스키마로 검사합니다(`tests/genrank.test.mjs`).

## 키를 받은 뒤

```bash
GENRANK_API_KEY=... node scripts/match_recalls.mjs   # bench/recall-match-report.json 작성
echo 'GENRANK_API_KEY=...' > .dev.vars && npx wrangler dev   # 실제 값으로 로컬 확인
```

`match_recalls.mjs`는 분당 한도를 응답 헤더로 확인해 기다리고, 읽은 답은 `.cache/`에 남겨 같은 주에 다시 부르지 않습니다. 실제 수치를 보기 전에 정한 폐기 기준은 일치 브랜드 5곳 미만, 또는 AI 답변의 절반 이상이 이미 리콜을 말하는 경우입니다.

## 정부 공표 수집

`npm run collect`로 다시 수집합니다. 공개 화면을 연결 3개, 0.12초 간격으로 읽고 중간에 멈춰도 이어서 받습니다.

| 포털 | 상태 | 공표 | 범위 |
|---|---|---|---|
| 소비자24 | 직접 수집 | 2,480건 | 목록 3,193건 전부 확인. 국가기술표준원 공표 713건은 원 기관에서 읽어 중복 제외 |
| 국가기술표준원 제품안전정보센터 | 직접 수집 | 713건 | 2024년 이후 국내 리콜 전부 |
| 식품안전나라 | 직접 수집 | 314건 | 포털이 지금 공개하는 목록만. 내려간 과거 공표는 없음. 15건은 상세 화면이 열리지 않아 목록 주소로 연결 |
| 의약품안전나라 | 수집 안 함 | 0건 | robots.txt가 수집기를 거절. 의약품·의약외품·화장품 회수는 소비자24 등록분으로 대신하고, 행정처분은 data.go.kr 무료 키 필요 |

- 소비자24의 `기타`와 `회수권고`는 `administrative`로 분류하고 화면에 원문 표기를 함께 보여 줍니다.
- 수입사 이름으로 올라온 자동차 공표는 차종으로 브랜드를 나눕니다(예: 에프엘오토의 Navigator는 링컨).
- 개인 휴대전화 번호와 이메일은 저장하지 않습니다.
- `data/recalls-kv-bulk.json`은 `wrangler kv bulk put`용입니다. KV에 더 새로운 수집본이 있으면 앱이 그것을 씁니다. KV 연결은 `wrangler.toml`에 주석으로 준비해 두었습니다.

## 한계

- 0건은 "수집 범위에 공표가 없음"이며 안전하다는 뜻이 아닙니다.
- 브랜드 표기는 `src/recalls/brands.ts`의 별칭표로 잇습니다. 표에 없는 별칭은 놓칠 수 있습니다.
- 공유 이미지는 첫 화면, 카테고리, 주요 브랜드, 예시 공표에 전용 PNG가 있고 나머지는 공표 종류별 PNG를 씁니다. 새로 수집하면 `make og`로 다시 그려야 건수가 맞습니다.
- 사이트맵에는 하루 호출 한도를 지키려고 앞쪽 카테고리와 상위 브랜드에 공표가 있는 카테고리만 넣습니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `make test` | 형 검사와 외부 통신 없는 시험 |
| `make hygiene` | 추적 파일, 커밋 문구, 렌더링한 화면의 금지 문자열 검사 |
| `make og` | 공유 이미지 PNG를 `public/og/`에 다시 그림 |
| `make capture` | 두 너비에서 화면과 주요 동작 확인, 스크린샷 저장 (처음 한 번 `npx playwright install chromium-headless-shell`) |
| `npm run match -- --dry-run` | 예시 순위와 실제 공표로 대조 과정 확인 |

MIT License
