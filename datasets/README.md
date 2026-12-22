# 한국 정부 리콜·회수 공표 3,507건 (2024-01-01 ~ 2026-12-22)

소비자24, 국가기술표준원 제품안전정보센터, 식품안전나라에 올라온 공표를 한 가지 형식으로 맞춘 JSON입니다. 포털마다 다른 칸 이름, 날짜, 조치 이름을 통일했고, 모델명·제조번호·바코드를 본문에서 뽑아 배열로 담았습니다. 회원 가입이나 키 없이 받을 수 있습니다.

| 파일 | 내용 |
|---|---|
| [`data/recalls-snapshot.json`](../data/recalls-snapshot.json) | 공표 3,507건과 포털별 수집 범위 |
| [`data/snapshots/2026-52.json`](../data/snapshots/2026-52.json) | 2026-52주에 AI 추천과 대조한 주간 기록 |
| [`bench/answers.json`](../bench/answers.json) | AI 답변 1,614건마다 읽은 이름과 리콜 표현(답변 원문은 제외) |
| [`bench/validation-audit.json`](../bench/validation-audit.json) | 검출 규칙과 브랜드 연결을 하나씩 확인한 기록 |

## 바로 쓰기

```bash
curl -LO https://raw.githubusercontent.com/crypto-mma/genrank-recall-envelope/main/data/recalls-snapshot.json

# 라벨에 A1642가 적힌 제품의 공표 찾기
jq '.records[] | select(.model_numbers | any(startswith("A1642"))) | {product_name, published_date, official_url}' recalls-snapshot.json
```

```python
import json
from collections import Counter

records = json.load(open("recalls-snapshot.json", encoding="utf-8"))["records"]
print(Counter(r["recall_type"] for r in records))   # 자발적 944, 강제 1,362, 행정조치 1,201
```

## 구성

| 출처 | 공표 | | 종류 | 공표 |
|---|---|---|---|---|
| 소비자24 | 2,480 | | 생활용품 (`household`) | 1,456 |
| 국가기술표준원 제품안전정보센터 | 713 | | 기타 (`other`) | 553 |
| 식품안전나라 | 314 | | 자동차·이동수단 (`mobility`) | 491 |
|  |  | | 유아·어린이 (`baby`) | 386 |
|  |  | | 식품 (`food`) | 314 |
|  |  | | 가전 (`appliances`) | 278 |
|  |  | | 화장품 (`cosmetics`) | 29 |

모델명이나 제조번호가 하나 이상 들어 있는 공표는 2,138건, 바코드가 있는 공표는 398건입니다.

## 공표 한 건의 칸

| 칸 | 형식 | 뜻 |
|---|---|---|
| `id` | 문자열 | 출처와 원문 번호. `c24-`, `kats-`, `food-`로 시작 |
| `source_agency` | 문자열 | 공표를 읽은 포털 |
| `origin_agency` | 문자열 | 공표문에 적힌 원 기관. 국토교통부 등 |
| `category` | 문자열 | 위 표의 7가지 |
| `brand_raw`, `company_raw` | 문자열 | 원문에 적힌 브랜드와 사업자 |
| `brand_keys` | 배열 | 책임 있는 브랜드를 통일한 이름. 별칭표는 [`src/recalls/brands.ts`](../src/recalls/brands.ts) |
| `mention_keys` | 배열 | 제품명에만 나온 다른 브랜드. 호환 필터 등 |
| `product_name` | 문자열 | 원문 제품명 |
| `model_numbers`, `barcodes` | 배열 | 대상 모델명·제조번호, 바코드 |
| `all_lots` | 참·거짓 | 번호 목록 없이 전체가 대상인 경우 참 |
| `made_period` | 문자열 | 대상 제조 기간 |
| `recall_type` | 문자열 | `voluntary` 자발적 시정, `mandatory` 강제 회수·명령, `administrative` 행정조치·권고 |
| `recall_type_raw` | 문자열 | 원문에 적힌 조치 이름 |
| `published_date` | 날짜 | 공표일, `YYYY-MM-DD` |
| `hazard_summary` | 문자열 | 위해 내용. 긴 글은 줄임 |
| `contact` | 문자열 | 공표된 대표번호. 휴대전화 번호와 이메일은 뺌 |
| `official_url` | 주소 | 공표 원문 |
| `collected_at_kst` | 시각 | 읽은 시각, 한국 시간 |

형식 정의는 [`src/recalls/types.ts`](../src/recalls/types.ts), 원문을 이 칸으로 옮기는 규칙은 [`src/recalls/normalize.ts`](../src/recalls/normalize.ts)에 있습니다.

## 다시 만들기

```bash
npm install
npm run collect   # 정부 포털 공개 화면을 천천히 읽음. 멈추면 이어서 받음
make bench        # 저장된 판독 자료로 모든 수치를 다시 계산해 공개본과 한 글자까지 비교. 키와 통신 불필요
npm run match     # GENRANK_API_KEY가 있을 때 새 주 AI 답변을 읽음
npm run week      # data/snapshots에 그 주 기록을 남김. 이미 있는 주는 고치지 않음
```

수집은 [`scripts/collect_recalls.mjs`](../scripts/collect_recalls.mjs), 대조는 [`scripts/match_recalls.mjs`](../scripts/match_recalls.mjs)가 맡습니다.

## 쓰기 전에 알아 둘 것

- 공표가 없다는 것은 이 자료에서 찾지 못했다는 뜻입니다. 안전하다는 뜻이 아닙니다.
- 식품안전나라는 지금 공개 중인 목록만 읽었습니다. 포털에서 내려간 과거 공표는 없습니다. 의약품안전나라는 robots.txt가 수집기를 거절해 읽지 않았습니다.
- 브랜드 연결은 완전하지 않습니다. 공표 100건을 무작위로 뽑아 확인했을 때, AI 상위 브랜드의 공표 11건 중 2건을 잇지 못했습니다. 이 확인은 저장소를 만든 AI 코딩 도구가 했고 사람 검수는 아직입니다.
- 모델명은 공표문에서 규칙으로 뽑았습니다. 판단이 필요한 일에는 `official_url`의 원문을 함께 확인하세요.

## 출처 표기와 이용 조건

정부 공표의 출처는 소비자24(공정거래위원회), 제품안전정보센터(국가기술표준원), 식품안전나라(식품의약품안전처)입니다. 이 저장소의 MIT License는 코드에만 적용됩니다. 포털별 공공누리 유형은 확인하지 못했으니, 다시 배포하거나 상업적으로 쓰기 전에 각 포털의 이용 조건을 확인하고 출처를 남겨 주세요.

AI 추천 순위와 답변에서 나온 수치의 출처는 [GenRank.com](https://www.genrank.com/ko-kr)입니다. GenRank 자료 자체를 다시 배포하는 용도로는 쓸 수 없습니다.

빠진 별칭이나 잘못 이어진 공표를 찾으면 [이슈](https://github.com/crypto-mma/genrank-recall-envelope/issues)로 `id`와 함께 알려 주세요.
