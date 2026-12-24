# 리콜 봉투

AI가 추천한 물건을 정부 리콜·회수 공표와 대조하고, 답변 속 그 문장에 도장을 찍어 봉투 하나로 보내는 웹 서비스입니다. 봉투는 그림 카드로 저장하고, 담긴 제품의 순위 변화와 새 공표는 매주 RSS와 캘린더로 받습니다.

- **바로 쓰기:** <https://recall-envelope.vercel.app>
- **시연 영상:** <https://youtu.be/fy0b5Dfmta0> (41초 · 한국어 내레이션 · 3차 `#FAF8F4` UI 기준)
- **이번 주 발견:** 2026-52주 AI 추천 답변 1,500건 중 리콜·회수 공표가 있는 브랜드를 권한 답변은 597건, 그 공표를 짚은 답변은 **0건**(95% 상한 0.6%). [주간 기록](https://recall-envelope.vercel.app/week/2026-52) · [계산 원본](bench)
- **화면 폭별 실측:** 360~1280px 여섯 폭에서 가로 넘침 0px, 첫 도장까지 첫 화면에 보임. [docs/mobile-layout.md](docs/mobile-layout.md)

| 첫 화면 (375x812) | 저장한 도장 카드 (1080x1350) | 주간 변동 봉투 | 데스크톱 (1280x800) |
|---|---|---|---|
| <img src="docs/screenshots/mobile-home.png" width="170" alt="375px 첫 화면: 붙여넣기 칸과 도장이 찍힌 AI 답변"> | <img src="docs/screenshots/stamp-card.png" width="200" alt="제품마다 도장이 찍힌 봉투 그림 카드"> | <img src="docs/screenshots/mobile-weekly.png" width="170" alt="제품마다 지난주와 견준 순위와 새 공표"> | <img src="docs/screenshots/desktop-home.png" width="330" alt="1280px 첫 화면"> |

**디자인 토큰과 검사** (`npm run design-audit`, 자세한 값은 [실측 문서](docs/mobile-layout.md)): 바탕 `#FAF8F4` · 봉투 `#FFFDF9` · 글자 `#1A1917` · 경고 `#E11D48` · 안전 `#0F766E` · Pretendard / IBM Plex Mono. `linear-gradient`·`radial-gradient` 0건, `backdrop-filter` 0건, 이모지 아이콘 0건, 왼쪽 색 띠 카드 0건. 375px와 1280px에서 그린 화면 9종의 글자 대비는 최저 4.56:1.

**따로 열리는 화면.** 화면마다 제목, 설명, 공유 이미지를 코드에서 만들고, 네 주소가 모두 다른지 시험합니다([`tests/pages.test.mjs:195`](tests/pages.test.mjs#L195)). 짧은 주소는 [`src/app.ts:586`](src/app.ts#L586), 메타 태그는 [`src/views/layout.ts:32`](src/views/layout.ts#L32)에 있습니다.

| 주소 | `<title>` | 제목·설명·og:image를 만드는 곳 |
|---|---|---|
| [`/brand/stokke`](https://recall-envelope.vercel.app/brand/stokke) | 스토케 리콜·회수 공표 1건과 대상 모델 | [`src/app.ts:360`](src/app.ts#L360) |
| [`/category/strollers`](https://recall-envelope.vercel.app/category/strollers) | 유모차 및 카시트 AI 추천 상위 20개의 정부 리콜 공표 대조 | [`src/app.ts:319`](src/app.ts#L319) |
| [`/q/lightweight-strollers-travel-ko`](https://recall-envelope.vercel.app/q/lightweight-strollers-travel-ko) | "여행용으로 좋은 경량 유모차는?" AI 답변과 정부 공표 대조 | [`src/app.ts:452`](src/app.ts#L452) |
| [`/week/2026-52`](https://recall-envelope.vercel.app/week/2026-52) | 2026-52주 AI 추천과 정부 공표 대조 기록 | [`src/views/week.ts:17`](src/views/week.ts#L17) |

## 실행

Node.js 22.18 이상이면 됩니다. API 키가 없어도 저장소에 든 2026-52주 GenRank 실측 자료로 모든 화면이 열립니다.

```bash
npm install
npm run dev      # http://localhost:8787
npm run build    # Vercel 배포본을 .vercel/output에 만듦
make test        # 형 검사와 시험. 외부 통신 없음
make design      # 디자인 검사. 처음 한 번 npx playwright install chromium-headless-shell
make hygiene     # 비밀값, 금지 문자열, 색인 설정 검사
```

환경 변수는 `GENRANK_API_KEY` 하나이고 선택입니다. 넣으면 새 주 측정을 직접 읽습니다. 로컬에서는 `.dev.vars`에 `GENRANK_API_KEY=...`로 적으며, 이 파일은 커밋되지 않습니다.

## GenRank API v2

호출하는 경로 전부입니다. 모두 `GET`, `language=ko`이고 완료된 주차마다 한 번만 요청합니다. 코드는 [`src/genrank/client.ts`](src/genrank/client.ts)에 있습니다.

| 경로 | 쓰는 곳 |
|---|---|
| `GET /runs` | 최신 완료 주차, 저장본 갱신 기준 |
| `GET /categories` | 첫 화면의 카테고리와 상위 브랜드 |
| `GET /categories/{key}/rankings` | 카테고리 대조표, 붙여넣은 이름의 순위, 공표 미발견 브랜드 |
| `GET /categories/{key}/questions` | 카테고리별 질문, 안전·신뢰 질문 찾기, 사이트맵 |
| `GET /questions/results` | 카테고리 질문들의 답변 원문 |
| `GET /questions/{slug}/results` | 제품마다 대조한 답변, 답변과 공표를 나란히 보는 화면 |
| `GET /entities/{slug}/overview` | 브랜드의 카테고리별 순위 |
| `GET /entities/search` | 순위표에 없는 이름 찾기. 붙여넣기 한 번에 최대 5회 |

시험용 응답은 공식 OpenAPI 3.1.0 파일의 스키마로 검사합니다(`tests/genrank.test.mjs`). 키가 없으면 `data/genrank-snapshot.json`을 보여 주고, 키가 있으면 새 주차를 읽어 저장합니다. API가 답하지 않을 때는 저장본으로 돌아가며, 오래된 값이면 화면에 저장 시각을 적습니다.

## 공식 조건 24개와 구현 위치

공식 조건 8개 영역 3개씩을 구현 위치에 이은 표입니다. 괄호의 점수는 공식 배점이며 채점 결과가 아닙니다.

| # | 조건 | 구현 | 확인 |
|---|---|---|---|
| | **1. 독창성** | | |
| 1 | 이미 많이 나온 형식이 아닌 것을 만든다 (순위표, AI 비교 화면, GEO·노출 진단 대시보드 제외) (3점) | 순위표가 아니라 받은 AI 답변에서 제품을 찾아 정부 공표와 하나씩 대조함 [`src/views/check.ts:103`](src/views/check.ts#L103) | [대조한 답변](https://recall-envelope.vercel.app/check?preset=stroller) · [화면](docs/screenshots/ai-paste-desktop.png) |
| 2 | 다른 참가작과 같은 사람에게 같은 결과를 주지 않는다 (2점) | 결과는 그 사람이 붙여넣은 글과 라벨 번호로 정해짐 [`src/answer-check.ts:125`](src/answer-check.ts#L125) [`src/recalls/match.ts:185`](src/recalls/match.ts#L185) | [SUV 답변 결과](https://recall-envelope.vercel.app/api/check-answer?preset=suv) |
| 3 | 처음 본 사람이 "이런 것도 되는구나" 하고 남에게 알리고 싶을 만큼 새롭다 (5점) | AI 답변의 그 문장에 도장을 찍은 봉투를 1080x1350 그림 카드나 주소 하나로 보냄 [`src/views/stamp-card.ts:20`](src/views/stamp-card.ts#L20). 받은 사람은 로그인 없이 같은 판정을 봄 [`src/views/check.ts:133`](src/views/check.ts#L133) [`src/views/check.ts:141`](src/views/check.ts#L141); 가족·중고거래 문구와 공유 카드 [`src/views/parts.ts:263`](src/views/parts.ts#L263) [`src/views/parts.ts:252`](src/views/parts.ts#L252) | [요요3 공표](https://recall-envelope.vercel.app/recall/kats-10020829) · [공유 카드](https://recall-envelope.vercel.app/og/page/check.png) |
| | **2. 데이터의 새 쓰임** | | |
| 4 | GenRank.com 데이터에 다른 데이터나 기능(지도, 일정, 가격, 공공 데이터, 기기 기능, 게임, 업무 흐름)을 엮어 새 일을 한다 (3점) | 정부 공표 3,507건, 카메라 라벨 읽기, 캘린더를 엮음 [`src/recalls/match.ts:95`](src/recalls/match.ts#L95) [`public/app.js:449`](public/app.js#L449) [`src/box.ts:61`](src/box.ts#L61) | [AI 답변과 공표](https://recall-envelope.vercel.app/question/lightweight-strollers-travel-ko) · [화면](docs/screenshots/question-compare-desktop.png) |
| 5 | 화면의 핵심 결과를 GenRank.com API 응답으로 만든다 (지어내거나 코드에 적어 둔 데이터가 아니다) (2점) | `/questions/{slug}/results`의 답변 원문과 `/rankings`의 순위를 읽음 [`src/genrank/client.ts:255`](src/genrank/client.ts#L255) [`src/app.ts:112`](src/app.ts#L112) | [/api/runs](https://recall-envelope.vercel.app/api/runs) · [/api/diagnose](https://recall-envelope.vercel.app/api/diagnose) |
| 6 | 이 서비스가 아니면 알 수 없던 사실을 데이터에서 찾아 근거와 함께 보여 준다 (5점) | 첫 화면 영수증 카드에 바로 보임: 공표가 있는 브랜드를 권한 답변 597건 중 그 공표를 짚은 답변 0건 [`src/views/evidence.ts:17`](src/views/evidence.ts#L17) [`bench/`](bench) | [주간 기록](https://recall-envelope.vercel.app/week/2026-52) · [반대 사례](https://recall-envelope.vercel.app/#baseline) |
| | **3. 사용자와 문제** | | |
| 7 | 쓰는 사람과 그 사람이 이 서비스를 여는 순간을 구체적으로 정한다 (3점) | AI 추천을 받은 직후, 집에 있거나 중고로 들인 물건의 번호를 볼 때 [`src/views/home.ts:15`](src/views/home.ts#L15) | [첫 화면](https://recall-envelope.vercel.app/) |
| 8 | 첫 화면 한 줄로 무엇을 하는 서비스인지 알린다 (2점) | "AI가 추천한 물건, 정부 리콜·회수 공표와 대조하세요" [`src/views/home.ts:14`](src/views/home.ts#L14) | [375px](docs/screenshots/mobile-home.png) · [1280px](docs/screenshots/desktop-home.png) |
| 9 | 설명을 읽지 않고도 첫 화면에서 바로 쓰고, 다시 찾아올 이유가 있다 (저장, 새 주 변동 추적, 캘린더 등) (5점) | 붙여넣기 칸과 실제 답변 단추, 바로 아래 도장 찍힌 봉투, 봉투마다 월요일 캘린더 알림. 담은 제품의 순위 변화와 새 공표를 매주 견주는 변동 봉투와 RSS [`src/watch.ts:56`](src/watch.ts#L56) [`src/views/check.ts:207`](src/views/check.ts#L207) [`src/views/box.ts:13`](src/views/box.ts#L13) [`src/weeks.ts:57`](src/weeks.ts#L57) | [/box](https://recall-envelope.vercel.app/box) · [/box.ics](https://recall-envelope.vercel.app/box.ics) · [/feed.xml](https://recall-envelope.vercel.app/feed.xml) |
| | **4. 핵심 기능** | | |
| 10 | 데모에서 핵심 기능이 실제 GenRank.com 데이터로 의미 있는 결과(발견, 답, 추천)를 낸다 (3점) | 실제 Gemini 답변에서 스토케 요요3만 제품 일치, 부가부 버터플라이는 다른 제품(하이체어)으로 구분 [`src/recalls/match.ts:163`](src/recalls/match.ts#L163) [`tests/check.test.mjs:25`](tests/check.test.mjs#L25) | [결과](https://recall-envelope.vercel.app/check?preset=stroller) |
| 11 | 사람이 직접 고르거나 넣은 것(브랜드, 카테고리, 질문, 장소, 조건)에 맞춰 결과가 달라진다 (2점) | AI 답변 글, 모델명, 바코드, 카테고리, 브랜드 [`src/app.ts:166`](src/app.ts#L166) [`src/app.ts:525`](src/app.ts#L525) | [/?q=A1642](https://recall-envelope.vercel.app/?q=A1642) · [보조배터리](https://recall-envelope.vercel.app/category/products-electronics-power) |
| 12 | 결과를 보고 그 사람이 바로 할 일이 분명하고, 그 일을 화면에서 이어서 할 수 있다 (5점) | 번호 대조, 원문 열기, 교환·환불 문의 복사, 보관함 담기 [`src/views/parts.ts:209`](src/views/parts.ts#L209) [`src/views/parts.ts:220`](src/views/parts.ts#L220) | [A1642](https://recall-envelope.vercel.app/recall/kats-10021263?model=A1642) · [화면](docs/screenshots/recall-detail-desktop.png) |
| | **5. 디자인과 만듦새** | | |
| 13 | 흔한 AI 디자인을 쓰지 않는다 (보라·파랑 그라데이션, 이모지 아이콘, 한쪽 색 띠 카드, 카드와 숫자 상자 격자, 빛나는 유리 상자 금지) (3점) | 접힌 덮개, 두 겹 테두리 도장, 뜯는 선으로 된 봉투. 도장과 로고는 직접 그림. 빨강은 공표에 그 제품이 있을 때만 씀. 색 번짐 배경, 그림 문자, 한쪽 색 띠, 유리 효과가 없는지 자동 검사 [`scripts/hygiene.mjs:28`](scripts/hygiene.mjs#L28) [`public/styles.css:189`](public/styles.css#L189) | [1280px](docs/screenshots/desktop-home.png) |
| 14 | 화면 문구를 이 서비스에 맞게 구체적으로 쓴다 (2점) | "일치 1건", "다른 제품 1건", "하이체어 공표 · 이 제품 아님" [`src/views/parts.ts:66`](src/views/parts.ts#L66) [`src/views/parts.ts:118`](src/views/parts.ts#L118) | [표시 뜻](https://recall-envelope.vercel.app/check) |
| 15 | 정보의 순서, 여백, 글꼴, 색을 이 서비스를 위해 정해 휴대폰에서도 완성도가 눈에 띄게 높다 (5점) | 도장은 모두 오른쪽 한 칸에 줄을 맞추고, 여섯 화면 폭에서 첫 도장까지 첫 화면에 들어옴([실측](docs/mobile-layout.md)). 좁은 화면에서는 답변마다 바로 아래에 그 답변의 공표를 놓음 [`src/views/pages.ts:366`](src/views/pages.ts#L366) [`public/styles.css:456-460`](public/styles.css#L456-L460) [`public/styles.css:463-513`](public/styles.css#L463-L513) [`public/styles.css:450-453`](public/styles.css#L450-L453) | [375px](docs/screenshots/mobile-home.png) · [1280px](docs/screenshots/desktop-home.png) |
| | **6. 검색 노출** | | |
| 16 | 누구나 여는 공개 주소에 검색엔진 색인 가능 배포, 첫 HTML에 본문 (4점) | 서버 렌더링, `/robots.txt` 전체 허용. 없는 화면만 noindex [`src/app.ts:63`](src/app.ts#L63) [`src/app.ts:600`](src/app.ts#L600) [`src/app.ts:75`](src/app.ts#L75) | [/](https://recall-envelope.vercel.app/) · [/robots.txt](https://recall-envelope.vercel.app/robots.txt) |
| 17 | 페이지마다 고유 title, meta description, og:image (3점) | [`src/views/layout.ts:32`](src/views/layout.ts#L32) [`src/views/layout.ts:43`](src/views/layout.ts#L43) [`tests/pages.test.mjs:41`](tests/pages.test.mjs#L41) | [네 주소](#리콜-봉투) · [/og/page/home.png](https://recall-envelope.vercel.app/og/page/home.png) |
| 18 | 브랜드, 카테고리, 질문마다 따로 열리는 개별 주소와 sitemap.xml (3점) | [`src/app.ts:483`](src/app.ts#L483) [`src/app.ts:330`](src/app.ts#L330) [`src/app.ts:436`](src/app.ts#L436) | [/sitemap.xml](https://recall-envelope.vercel.app/sitemap.xml) · [/brand/bugaboo](https://recall-envelope.vercel.app/brand/bugaboo) |
| | **7. GenRank.com 연결** | | |
| 19 | 데이터 바로 옆에 그 데이터가 나온 GenRank.com 페이지 링크 (5점) | 도장마다 브랜드, 질문, 카테고리 원문 링크 [`src/views/check.ts:144`](src/views/check.ts#L144) [`src/views/parts.ts:142`](src/views/parts.ts#L142) [`src/genrank/links.ts:6`](src/genrank/links.ts#L6) | [유모차 순위](https://recall-envelope.vercel.app/category/products-baby-strollers) |
| 20 | 데이터 옆에 측정 주 표기 (3점) | "2026-52주 (2026-12-20)" [`src/views/parts.ts:138`](src/views/parts.ts#L138) [`src/genrank/links.ts:9`](src/genrank/links.ts#L9) | [질문 화면](https://recall-envelope.vercel.app/question/lightweight-strollers-travel-ko) |
| 21 | 응답을 저장해 두고 쓰고, 새 주 측정이 나오면 다시 읽어 갱신 (2점) | `/runs`의 완료 주차가 바뀌면 저장본을 새로 읽음 [`src/genrank/client.ts:220`](src/genrank/client.ts#L220) [`src/genrank/store.ts:9`](src/genrank/store.ts#L9) [`vercel/server.mjs:19`](vercel/server.mjs#L19) | [/api/runs](https://recall-envelope.vercel.app/api/runs) |
| | **8. 안정성** | | |
| 22 | API 키를 저장소와 화면에 드러내지 않는다 (4점) | 서버 비밀값으로만 읽음 [`src/genrank/client.ts:260`](src/genrank/client.ts#L260) [`scripts/hygiene.mjs:21`](scripts/hygiene.mjs#L21) [`tests/genrank.test.mjs:62`](tests/genrank.test.mjs#L62) | [/api/diagnose](https://recall-envelope.vercel.app/api/diagnose) |
| 23 | 빈 결과, 느린 응답, API 오류를 화면에서 알려 준다 (3점) | 번호를 못 찾음, 답변에 제품 이름이 없음, 빈 보관함마다 이유와 다음 단추를 보여 줌 [`src/views/parts.ts:101`](src/views/parts.ts#L101) [`src/views/parts.ts:159`](src/views/parts.ts#L159) [`src/views/home.ts:146`](src/views/home.ts#L146) [`scripts/capture_edge_states.mjs:30`](scripts/capture_edge_states.mjs#L30) | [상태 화면](docs/screenshots/edge-states.png) · [없는 번호](https://recall-envelope.vercel.app/?q=ZX-90817) · [빈 보관함](https://recall-envelope.vercel.app/box) |
| 24 | README에 무엇인지, 실행 방법, 쓴 GenRank.com API 경로를 적는다 (3점) | [소개](#리콜-봉투), [실행](#실행), [GenRank API v2](#genrank-api-v2) | 이 문서 |

![AI 답변을 붙여넣어 제품마다 대조한 화면](docs/screenshots/ai-paste-desktop.png)

![빈 결과, 빈 보관함, 지난 측정값, 느린 응답을 알리는 화면](docs/screenshots/edge-states.png)

상태 그림은 실제 앱에 끊긴 연결을 넣어 찍었습니다([`scripts/capture_edge_states.mjs`](scripts/capture_edge_states.mjs)).

## 실측 결과 (GenRank 2026-52주, 측정 방법 7.2판)

AI 추천 상위 20위 안 브랜드 50곳에 정부 공표 266건이 있습니다. 공표가 있는 브랜드를 권한 답변 597건 중 그 공표를 짚은 답변은 **0 / 597건 (95% 상한 0.6%)**, 구매 전 리콜 조회를 권한 답변은 2 / 597건 (95% 상한 1.2%)입니다. 반면 강제 회수 1,362건 중 AI 상위 20위 브랜드 것은 **12건**뿐입니다. 위험은 AI가 이름도 부르지 않는 물건에 몰려 있어 번호 대조가 필요합니다.

| 무엇을 셌나 | 일반 추천 질문 250개 | 안전·신뢰 질문 대조군 19개 |
|---|---|---|
| 리콜을 말한 답변 | 3 / 1,500건 (95% 상한 0.6%) | 2 / 114건 (95% 상한 6.2%) |
| 공표가 있는 브랜드를 권하며 그 공표를 짚은 답변 | 0 / 597건 (95% 상한 0.6%) | 0 / 13건 (95% 상한 22.8%) |
| 1단계 제품·모델 일치: 탈것 | 0 / 120건 (95% 상한 3.1%) | 해당 답변 없음 |
| 1단계 제품·모델 일치: 그 밖의 소비재 | 0 / 6건 (95% 상한 39.0%) | 해당 답변 없음 |
| 2단계 같은 브랜드 다른 제품: 탈것 | 0 / 44건 (95% 상한 8.0%) | 0 / 3건 (95% 상한 56.1%) |
| 2단계 같은 브랜드 다른 제품: 그 밖의 소비재 | 0 / 427건 (95% 상한 0.9%) | 0 / 10건 (95% 상한 27.8%) |
| 3단계 공표 미발견 | 답변 903건 | 답변 101건 |

- **세는 규칙:** 상위 20위에 공표가 있는 브랜드가 든 카테고리 38개의 진행 중인 질문을 모두 읽고, 답변 하나를 가장 높은 단계에 한 번만 넣으며, 이름은 질문과 같은 품목의 공표하고만 맞춥니다(다른 품목의 공표는 세지 않음).
- 95% 상한은 윌슨 구간의 위쪽 끝입니다. 여러 AI가 같은 질문에 답해 답변끼리 완전히 독립은 아니므로 어림값입니다. 소비재 1단계는 답변이 6건뿐이라 상한이 39.0%로 큽니다.
- 공표 266건 중 218건은 탈것만 만드는 브랜드 17곳의 것입니다. 그래서 탈것과 소비재를 나눠 적습니다.
- 리콜을 말한 답변 5건은 [기준선 답변](https://recall-envelope.vercel.app/#baseline)에서 원문과 함께 볼 수 있습니다.
- 폐기 기준: 일치 브랜드가 5곳 미만이거나, 답변의 10% 이상이 이미 리콜을 말하면 이 서비스의 전제를 버립니다([`scripts/match_recalls.mjs:160`](scripts/match_recalls.mjs#L160)). 두 질문 묶음 모두 해당하지 않았습니다. 처음에는 절반(50%)으로 정했고, 첫 측정을 본 뒤 더 엄격한 10%로 바꿨습니다.

`make bench`는 저장된 판독 자료 [`bench/answers.json`](bench/answers.json)으로 모든 수치를 다시 계산해 [`bench/recall-match-report.json`](bench/recall-match-report.json)과 한 글자까지 같은지 확인합니다. 키와 통신이 필요 없습니다.

### 검수 기록

[`bench/validation-audit.json`](bench/validation-audit.json)에 하나하나 적었습니다. 판정은 이 저장소를 만든 AI 코딩 도구가 했고, 사람 검수는 아직입니다.

- **리콜 표현 규칙:** 처음 규칙은 9건을 짚어 5건만 맞았습니다(정밀도 0.556). 보증 결함, 연료비 차액 회수, 중고 매트리스 회수처럼 뜻이 다른 표현이 섞였기 때문입니다. 고친 규칙은 5건 모두 맞지만 같은 답변을 보고 고쳤으므로, 다음 주 측정이 첫 독립 시험입니다.
- **놓친 답변:** 공표가 있는 브랜드를 말한 답변 597건에서 더 넓은 낱말로 찾은 문장 134개와 무작위 답변 25건을 읽었고, 놓친 리콜 언급은 0건이었습니다. 597건 전문을 모두 읽은 것은 아닙니다.
- **브랜드 연결:** 공표 100건을 무작위로 뽑으니 9건은 맞게 잇고 2건은 놓쳤으며 89건은 상위 브랜드가 아니었습니다. 상위 브랜드의 공표만 보면 11건 중 2건(18.2%)을 놓칩니다. 그래서 화면의 "공표 없음"은 이 표에서 찾지 못했다는 뜻이며, 줄을 열면 "이 표에서 공표 미발견"이라고 적고 안전 보증이 아니라고 알립니다.

### 주마다 쌓는 기록

`npm run week`가 그 주 결과를 `data/snapshots/<주>.json`으로 남기고, 이미 있는 주는 고치지 않습니다. 화면은 [`/week/2026-52`](https://recall-envelope.vercel.app/week/2026-52), 새 글 알림은 [`/week/rss.xml`](https://recall-envelope.vercel.app/week/rss.xml)입니다. 두 번째 주부터 지난주와의 차이를 함께 보여 줍니다.

## 그 밖의 명령

| 명령 | 하는 일 |
|---|---|
| `npm run layout` | 여섯 화면 폭을 다시 재어 `docs/mobile-layout.md`에 씀 |
| `make bench` | 공개한 수치를 저장 자료로 다시 계산 |
| `make hygiene` | 추적 파일, 커밋 문구, 렌더링한 화면의 금지 문자열과 색인 설정 검사 |
| `make og` | 공유 이미지 PNG를 `public/og/`에 다시 그림 |
| `make capture` | 두 너비에서 화면과 주요 동작 확인, 스크린샷 저장 (처음 한 번 `npx playwright install chromium-headless-shell`) |
| `npm run collect` | 정부 포털 공표 다시 수집 |
| `node scripts/record_demo.mjs` | 배포본을 실제로 눌러 찍은 시연 화면 녹화본을 `artifacts/`에 저장 (공개 영상은 41초 한국어 내레이션 · 3차 `#FAF8F4` UI 기준). `--base=주소`로 다른 주소를 찍음 (ffmpeg 필요) |

새 주를 재려면 `GENRANK_API_KEY`를 환경 변수로 넣고 `npm run match`, `npm run snapshot`, `npm run week`, `make og` 순서로 실행합니다. 분당 20회 이하로 천천히 부르고, 읽은 답은 `.cache/`에 남겨 같은 주에 다시 부르지 않습니다.

## 이 서비스의 주소

| 주소 | 내용 |
|---|---|
| `POST /api/check-answer` | `{"text": "AI 답변"}`을 보내면 이름마다 판정, 공표, GenRank 순위를 돌려줌. 글은 저장하지 않음 |
| `GET /api/check-answer?preset=stroller` | 실제 답변으로 해 본 결과 |
| `GET /api/check-model?brand=앤커&model=A1642` | 모델명과 제조번호 대조 |
| `GET /box?b=…`, `GET /box.ics?b=…` | 주소에 담긴 보관함 점검표와 매주 월요일 캘린더 알림 |
| `GET /feed.xml?b=…` | 담은 제품 5개까지의 주간 변동 RSS. `b`가 없으면 사이트 전체의 주간 기록 |
| `GET /api/stamp-card?b=…` | 도장 봉투 그림(SVG 1080x1350). 화면의 단추는 이것을 PNG로 바꿔 저장 |

## 배포

공개 주소는 Vercel에서 돌아갑니다. `vercel.json`이 `scripts/build_vercel.mjs`를 실행해 `public/`은 정적 파일로, 나머지 주소는 함수 하나([`vercel/server.mjs`](vercel/server.mjs))로 내보냅니다. 화면과 다시 써도 되는 API 응답은 `s-maxage=21600, stale-while-revalidate=86400`으로 방문자가 함께 쓰고, 문제가 표시된 화면과 붙여넣은 결과는 저장하지 않습니다.

```bash
vercel env add GENRANK_API_KEY production   # 키는 비밀값으로만 넣음
vercel deploy --prod
node scripts/capture_responsive.mjs --base=https://recall-envelope.vercel.app   # 배포본을 두 너비에서 검사
```

같은 코드가 Cloudflare Workers에서도 돌아갑니다(`npx wrangler deploy`, `npx wrangler secret put GENRANK_API_KEY`).

## 정부 공표 수집

공표 **3,507건**을 한 형식으로 맞춘 [JSON과 사용법](datasets/README.md)을 가입 없이 받아 쓸 수 있습니다.

공개 화면을 연결 3개, 0.12초 간격으로 읽고 중간에 멈춰도 이어서 받습니다. 칸 설명은 [`datasets/README.md`](datasets/README.md)에 있습니다.

| 포털 | 공표 | 범위 |
|---|---|---|
| 소비자24 | 2,480건 | 목록 3,193건 전부 확인. 국가기술표준원 공표 713건은 원 기관에서 읽어 중복 제외 |
| 국가기술표준원 제품안전정보센터 | 713건 | 2024년 이후 국내 리콜 전부 |
| 식품안전나라 | 314건 | 포털이 지금 공개하는 목록만. 15건은 상세 화면이 열리지 않아 목록 주소로 연결 |
| 의약품안전나라 | 0건 | robots.txt가 수집기를 거절해 읽지 않음. 의약품·화장품 회수는 소비자24 등록분으로 대신함 |

## 한계

- GenRank 새 측정 주는 자동으로 읽지만, 정부 공표는 `npm run collect`를 돌리고 다시 배포해야 늘어납니다. 주간 변동 봉투와 RSS에는 언제 수집분까지인지 날짜를 적습니다.
- 미발견은 "수집 범위와 별칭표에서 찾지 못함"이며 안전하다는 뜻이 아닙니다.
- 제품 일치는 이름이 같다는 뜻입니다. 실제 대상인지는 라벨의 제조번호로 확인해야 합니다. 공표가 모델 번호만 적은 경우 같은 제품이어도 "다른 제품"으로 나올 수 있습니다.
- 라벨 사진 읽기는 브라우저에 글자 인식 기능이 있을 때만 자동입니다. 없으면 사진을 보며 옮겨 적습니다. 사진은 기기 밖으로 나가지 않습니다.
- 사이트맵에는 하루 호출 한도를 지키려고 앞쪽 카테고리와 상위 브랜드에 공표가 있는 카테고리만 넣습니다.

코드는 MIT License입니다. GenRank 순위와 답변의 출처는 [GenRank.com](https://www.genrank.com/ko-kr), 정부 공표의 출처는 소비자24, 국가기술표준원, 식품안전나라이며 두 자료는 MIT 적용 대상이 아닙니다.
