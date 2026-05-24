# MongPet Connector — 외부 연동 계약 (SSoT)

> **버전**: `2026-06-15` (= `X-MongPet-Schema-Version` 권장값)
> **수용 가능 버전 (D+30 윈도우)**: `['2026-05-22', '2026-06-15']` — `'2026-05-22'` deprecated, D+30 (**2026-07-15**) 까지 수용
> **상태**: Track 1 계약 확정 (구현은 MongPet Phase 4, D+30~D+90)
> **대상 독자**: 외부 프로젝트 **MongPet CIG OS**(Commerce Intelligence & Growth OS) 개발팀
> **작성**: MongPet Select BE (김동현) — R23 channelVariants 정합 (사장 결정 lock L42, 2026-05-24)
> **위상**: 본 문서는 외부↔MongPet 연동의 **단일 진실 소스(SSoT)**. 외부 Connector는 이 계약만 보고 구현 가능해야 한다. 본 문서와 실제 MongPet 구현이 불일치하면 본 문서를 우선 갱신한 뒤 코드를 맞춘다.
> **동반 산출물**: 기계 판독 스펙 [`openapi-connector.yaml`](./openapi-connector.yaml) (Postman/코드젠 import) · 클라이언트 참조 구현 [`examples/connector-client.example.ts`](./examples/connector-client.example.ts) (HMAC 서명 + dry-run→commit→pull) · **AuditLog 명명 컨벤션** [`audit-log-action-conventions.md`](./audit-log-action-conventions.md) (양 시스템 컨벤션 비교 매트릭스). 세 파일의 버전은 `X-MongPet-Schema-Version`으로 동기화한다.
> **양 시스템 정합 SSoT**: petshop `shared/types/connector-contract.ts` (CIG OS `mongpet-dropship-os-dev/shared/types/connector-contract.ts` 1:1 mirror, drift 0 의무).

---

## 0. 개요

### 0.1 두 시스템의 역할

| 시스템 | 책임 |
|---|---|
| **MongPet CIG OS** (외부, 호출자) | 도매 상품 수집·시장분석·마진/리스크 평가·후보 승인(Sourcing) + 콘텐츠·광고 생성(Creative) |
| **MongPet Select** (본체, 제공자) | 상품 게시·고객 노출·AI 피팅·주문·결제·발주·송장·정산·CS의 **실 책임** |

### 0.2 불변 원칙 (위반 시 연동 거부)

1. **외부 승인 ≠ MongPet 게시.** 외부는 후보를 *제안*할 뿐, 고객 노출 결정권은 MongPet 운영자에게만 있다.
2. **외부는 MongPet DB에 직접 접근 금지.** 모든 교환은 본 문서의 REST API + HMAC 서명으로만.
3. **자동 게시 없음(초기).** 외부가 보낸 상품은 `ProductDraft`까지만 생성된다. 게시는 MongPet 운영자의 명시적 행위.
4. **개인정보·AI 피팅 결과 이미지·펫 사진은 외부로 절대 나가지 않는다.** (§5 참조)

### 0.3 연동 토폴로지

```
외부 CIG OS  ──HTTPS REST + HMAC(server-to-server)──▶  MongPet Select
   (client)                                               (server)

  [Inbound]  외부가 상품 후보 push    → POST /api/admin/import/*  → ProductDraft
  [Outbound] 외부가 성과/상품 pull    → GET  /api/connector/*     → read-only + 집계
  [Push,옵션] MongPet이 이벤트 알림    → 외부 callbackUrl          → thin notification
```

기본 base URL (예시): `https://api.mongpet.net` (운영) / staging은 별도 발급.

---

## 1. 인증 규약

### 1.1 발급 단위 — `ExternalSourcingProject`

MongPet 운영자가 외부 프로젝트 1건당 다음을 발급한다(발급 시 1회만 평문 노출):

| 항목 | 설명 |
|---|---|
| `sourceCode` | 프로젝트 식별자. `X-MongPet-Source` 헤더로 매 요청 전송. 예: `mongpet-cig-os` |
| **Bearer Token** | `Authorization: Bearer <token>`. MongPet은 SHA-256 해시만 저장. 분실 시 재발급. |
| **HMAC Secret** | 요청 서명용 공유 비밀. MongPet은 KMS 암호화 저장. |
| `scopes[]` | 허용 권한 (§7.1) |
| `ipAllowlist[]` | 허용 출발 IP/CIDR (운영 필수, 비면 거부) |
| `allowedSchemaVersions[]` | 허용 `X-MongPet-Schema-Version` |

초기 상태는 `SUSPENDED`. 운영자가 토큰·시크릿 전달 확인 후 `ACTIVE` 전환.

### 1.2 공통 요청 헤더 (6종)

```http
Authorization:            Bearer mp_ext_xxxxxxxx
X-MongPet-Source:         mongpet-cig-os
X-MongPet-Idempotency-Key: dec_20260615_000001        # 쓰기 요청 필수
X-MongPet-Schema-Version: 2026-06-15                  # 권장 신규 (R23 channelVariants 정식 인지)
                                                       # 또는 '2026-05-22' (deprecated, D+30 = 2026-07-15 까지 수용)
X-MongPet-Timestamp:      1747900800                  # Unix epoch seconds
X-MongPet-Signature:      9f8a...e3                   # hex, 아래 1.3
```

> **schemaVersion 정책 (사장 결정 lock L42, 2026-05-24, 의제 1 = C — deprecated 30일 윈도우 병행)**:
> - 신규: `'2026-06-15'` (`MONGPET_SCHEMA_VERSION`, 권장)
> - 구버전: `'2026-05-22'` deprecated, D+30 (**2026-07-15**) 까지 수용
> - D+30 시점 운영자가 `SUPPORTED_SCHEMA_VERSIONS` 에서 수동 제거
> - `GET /api/admin/import/schema` 응답에 `supportedVersions` + `deprecatedVersions` + `deprecationDates` 배열 노출 (외부 client 자동 동기화 정합)

### 1.3 HMAC 서명

**Canonical string** (정확히 이 순서, `.`로 결합):

```
{X-MongPet-Timestamp}.{METHOD}.{경로(쿼리 제외)}.{sha256(rawBody) hex}
```

- `rawBody` = 전송하는 **원본 바이트** (직렬화 후 재가공 금지). GET 등 body 없으면 `sha256("")`.
- 서명 = `HMAC-SHA256(hmacSecret, canonicalString)` 의 **hex** 인코딩.
- MongPet은 동일 계산 후 `timingSafeEqual` 비교. 불일치 → `401 EXTERNAL_SIGNATURE_INVALID`.

**예시 (Node.js, 외부 측 구현 참고)**:

```js
import crypto from 'crypto';
const ts = Math.floor(Date.now() / 1000).toString();
const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
const canonical = `${ts}.POST./api/admin/import/product-drafts.${bodyHash}`;
const signature = crypto.createHmac('sha256', HMAC_SECRET).update(canonical).digest('hex');
```

### 1.4 Timestamp / Replay 방지

- `|now - X-MongPet-Timestamp| > 300초(±5분)` → `401 EXTERNAL_TIMESTAMP_SKEW`.
- MongPet은 `(projectId, signature)` 단기 캐시로 동일 서명 재사용도 차단할 수 있다. 외부는 매 요청 새 timestamp + 새 서명을 생성할 것.

### 1.5 IP Allowlist

- 운영 환경: `request.ip ∉ ipAllowlist` → `403 EXTERNAL_IP_FORBIDDEN`. 외부 서버 고정 IP/NAT egress IP를 사전 등록.
- 프록시 경유 시 MongPet `trustProxy` 설정 기준 IP 평가.

### 1.6 Scope

요청 라우트가 요구하는 scope를 토큰이 보유해야 한다. 미보유 → `403 EXTERNAL_SCOPE_FORBIDDEN`. 매핑은 §7.1.

### 1.7 인증 실패 코드 요약

| 코드 | HTTP | 의미 |
|---|:--:|---|
| `EXTERNAL_AUTH_INVALID` | 401 | 토큰 미존재/불일치 |
| `EXTERNAL_PROJECT_DISABLED` | 403 | status ≠ ACTIVE |
| `EXTERNAL_SIGNATURE_INVALID` | 401 | HMAC 불일치 |
| `EXTERNAL_TIMESTAMP_SKEW` | 401 | timestamp 허용 범위 초과 |
| `EXTERNAL_IP_FORBIDDEN` | 403 | IP allowlist 위반 |
| `EXTERNAL_SCOPE_FORBIDDEN` | 403 | scope 부족 |

모든 에러 응답은 §0.4 표준 포맷: `{ "success": false, "error": { "code": "...", "message": "..." } }`.

---

## 2. Inbound — Import Gateway (외부 → MongPet)

### 2.1 흐름

```
외부: 후보 승인
 → POST /dry-run        (검증만, 영속 X)  ── 통과 확인
 → POST /product-drafts (commit, ProductDraft 생성)
 → ProductImportJob 추적 (GET /jobs/:id)
 → [MongPet 운영자] 검수 → publish → Product(PUBLISHED, 단 isActive는 운영자 활성화 시점)
```

### 2.2 엔드포인트 (9종)

| Method | Path | scope | 설명 |
|---|---|---|---|
| GET | `/api/admin/import/schema` | `import:dry-run` | 현재 수용 스키마/버전 반환 |
| POST | `/api/admin/import/product-drafts/dry-run` | `import:dry-run` | 생성 없이 18단계 검증만 |
| POST | `/api/admin/import/product-drafts` | `import:write` | ProductDraft 생성 (commit) |
| GET | `/api/admin/import/jobs/:id` | `import:dry-run` | import job 상태 |
| GET | `/api/admin/import/jobs/:id/items` | `import:dry-run` | job 내 후보별 결과 |
| POST | `/api/admin/import/jobs/:id/cancel` | `import:write` | 대기중 job 취소 |
| POST | `/api/admin/import/jobs/:id/rollback` | `import:write` | 생성된 draft 일괄 폐기 |
| GET | `/api/admin/import/errors` | `import:dry-run` | 실패 사유 목록(필터) |
| POST | `/api/admin/product-drafts/:id/publish` | **운영자 전용** | (외부 호출 불가 — MongPet 운영자 JWT+MFA) |

> publish는 외부 토큰으로 호출 불가. "외부 승인 ≠ 게시" 원칙의 강제 지점.

### 2.3 요청 — Export Package (배열 전송 가능)

`POST /product-drafts`(및 dry-run) body. 단건/배치 모두 `items[]`로 전송.

```jsonc
{
  "schemaVersion": "2026-06-15",                       // 신규 권장. '2026-05-22' D+30 윈도우 수용
  "items": [
    {
      "externalDecisionId": "dec_20260615_000001",   // 외부 결정 ID (idempotency 보조)
      "sourceSnapshotHash": "sha256:...",             // 원본 스냅샷 해시 (중복 검사)
      "source": {
        "platform": "DOMEGGOOK",                      // DOMEGGOOK | OWNERCLAN | ONCH | DIRECT | OTHER
        "supplierExternalKey": "supplier_123",        // 공급사 외부 식별자
        "supplierSkuCode": "DG-ABC-001",              // 원천 SKU (SupplierSku 매핑 키)
        "sourceProductId": "123456789",
        "sourceProductUrl": "https://.../product/123456789"
      },
      "product": {
        "title": "강아지 플리스 올인원 겨울옷",
        "subtitle": "말티즈·푸들 추천 보온 올인원",
        "categoryPath": ["DOG", "APPAREL", "WINTER"], // MongPet이 Category로 매핑
        "kind": "APPAREL",                            // APPAREL | HARNESS | LEASH | ACCESSORY
        "descriptionMarkdown": "상품 설명 초안",
        "tags": ["겨울옷", "플리스", "올인원"]
      },
      "images": {
        "mainImageUrl": "https://.../main.jpg",
        "detailImageUrls": ["https://.../detail1.jpg"],
        "usageMemo": "도매 상세페이지 제공 이미지"
      },
      "options": [
        { "externalOptionId": "opt_s_red", "color": "Red", "size": "S",
          "supplyPrice": 12000, "stock": 35 }
      ],
      "pricing": {
        "supplyPrice": 12000,                          // 도매 공급가 (원)
        "shippingFee": 3000,
        "recommendedSalePrice": 29900,
        "minAllowedSalePrice": 25900,
        "expectedMarginAmount": 8900,
        "expectedMarginRate": 0.297
      },
      "sizeChart": {                                   // 펫 의류(APPAREL/HARNESS) 필수
        "unit": "cm",
        "rows": [
          { "label": "S", "neck": 22, "chest": 34, "back": 24,
            "weightKgMin": 2.0, "weightKgMax": 3.5 }
        ],
        "sourceConfidence": 0.82                       // 0~1, OCR/수동/외부 신뢰도
      },
      "compliance": {
        "kcRequired": true,
        "kcNumber": null,                              // 없으면 게시 불가(검수에서 보완)
        "dualLabelRequired": true,
        "material": "polyester",
        "manufacturer": "unknown",
        "countryOfOrigin": "KR"
      },
      "sourcingDecision": {                            // 외부 판단 메타 (감사 기록용)
        "score": 84,
        "confidence": "MEDIUM",                        // LOW | MEDIUM | HIGH
        "approvedBy": "owner@cig-os",
        "approvedAt": "2026-06-15T10:00:00+09:00",
        "recommendationReasons": ["마진 기준 통과", "겨울 시즌 적합"],
        "riskReasons": ["KC 번호 최종 확인 필요"]
      },
      // ── R23 NEW-5 옵션 B: channelVariants (다채널 발행 변형) — 선택적 ──
      // 사장 결정 lock L42 (2026-05-24): 3채널 화이트리스트 + 5축
      //   - 채널: coupang / smartstore / gmarket (R29 합의, 11번가·kakao_gift 미포함)
      //   - 5축: copy(string 비공백) / images(string[]) / utm(string 비공백) /
      //          pricing.feeRate(number ∈ [0, 0.2]) / policy.allowAds(boolean)
      // - 미설정/null/빈 객체 → 검증 skip (회귀 0). petshop default 발행만.
      // - 일부 채널만 채움도 정합 (예: `{ coupang: {...} }` → 쿠팡만 변형, 나머지 default)
      // - 위반 시 pipeline 19단계 stage='BUSINESS_POLICY' + 8 에러 코드 (BLOCKER)
      // - SSoT: shared/types/connector-contract.ts (양 측 1:1 mirror, drift 0 의무)
      "channelVariants": {
        "coupang": {
          "copy": "쿠팡 키워드 헤드라인 (CTR 최적화)",
          "images": ["https://.../coupang-thumb.jpg"],
          "utm": "utm_source=coupang&utm_medium=cpc&utm_campaign=winter",
          "pricing": { "feeRate": 0.078 },             // 쿠팡 의류 수수료 7.8%
          "policy": { "allowAds": true }                // SKU Ad Eligibility Gate 분기
        },
        "smartstore": {
          "copy": "스마트스토어 검색어 최적화 제목",
          "images": ["https://.../smartstore-thumb.jpg"],
          "utm": "utm_source=smartstore&utm_medium=cpc&utm_campaign=winter",
          "pricing": { "feeRate": 0.0585 },            // 스마트스토어 의류 5.85%
          "policy": { "allowAds": true }
        },
        "gmarket": {
          "copy": "G마켓 헤드라인",
          "images": ["https://.../gmarket-thumb.jpg"],
          "utm": "utm_source=gmarket&utm_medium=cpc&utm_campaign=winter",
          "pricing": { "feeRate": 0.07 },              // G마켓 default 7%
          "policy": { "allowAds": false }               // 광고 비허용 채널 분기 예시
        }
      }
    }
  ]
}
```

### 2.4 dry-run vs commit

| | dry-run | commit |
|---|---|---|
| 경로 | `/dry-run` | `/product-drafts` |
| 18단계 검증 | 1~15 전부 | 1~15 전부 |
| Draft 영속 | ✗ (미리보기 JSON만) | ✓ (`ProductDraft` 생성) |
| AuditLog action | `IMPORT_DRY_RUN` | `IMPORT_DRAFT_CREATE` |
| idempotency | 선택 | **필수** (`X-MongPet-Idempotency-Key`) |

외부는 **항상 dry-run으로 먼저 검증** 후 commit할 것을 권장.

### 2.5 응답 — Import 결과

```jsonc
{
  "success": true,
  "data": {
    "result": "PARTIAL_SUCCESS",                       // SUCCESS | PARTIAL_SUCCESS | FAILED
    "jobId": "imp_20260522_0001",
    "mode": "COMMIT",                                  // DRY_RUN | COMMIT
    "summary": { "received": 5, "accepted": 2, "rejected": 3 },
    "items": [
      { "externalDecisionId": "dec_001", "status": "DRAFTED", "productDraftId": "pd_001" },
      { "externalDecisionId": "dec_002", "status": "REJECTED",
        "errors": [
          { "stage": "SIZE_CHART", "code": "SIZE_CHART_MISSING", "severity": "BLOCKER",
            "message": "펫 의류 상품은 사이즈표가 필요합니다." },
          { "stage": "PRICE_MARGIN", "code": "MARGIN_BELOW_FLOOR", "severity": "BLOCKER",
            "message": "예상 마진율이 정책 기준보다 낮습니다." }
        ] },
      { "externalDecisionId": "dec_003", "status": "SKIPPED_DUPLICATE",
        "duplicateOfProductId": "prod_existing_x" }
    ]
  }
}
```

item `status`: `VALIDATED`(dry-run 통과) / `DRAFTED`(생성됨) / `SKIPPED_DUPLICATE` / `REJECTED`.

### 2.6 Idempotency

- 동일 `X-MongPet-Idempotency-Key` 재전송 → **중복 생성 없이 기존 job 결과 반환** (HTTP 200, 동일 jobId).
- 같은 key + 다른 payload(`requestHash` 불일치) → `409 IMPORT_IDEMPOTENCY_CONFLICT`.

---

## 3. 검증 18단계 + 에러코드 사전

dry-run·commit 공통. BLOCKER 발생 시 해당 item REJECTED, WARNING은 통과하되 draft가 `ACTION_REQUIRED` 상태가 된다.

| # | 단계 | 대표 에러코드 (severity) |
|:--:|---|---|
| 1 | Auth | (§1.7 인증 코드) |
| 2 | Schema | `SCHEMA_VERSION_UNSUPPORTED`, `SCHEMA_FIELD_INVALID` (BLOCKER) |
| 3 | Idempotency | `IMPORT_IDEMPOTENCY_CONFLICT` (409) |
| 4 | SourcePlatform | `SOURCE_PLATFORM_UNKNOWN` (BLOCKER) |
| 5 | SupplierMapping | `SUPPLIER_NOT_FOUND`, `SUPPLIER_SKU_UNMAPPED` (BLOCKER) |
| 6 | Duplicate | `DUPLICATE_PRODUCT` (→ SKIPPED), `DUPLICATE_SKU` (WARNING) |
| 7 | Category | `CATEGORY_UNMAPPABLE` (BLOCKER) |
| 8 | Price/Margin | `MARGIN_BELOW_FLOOR`, `SALE_PRICE_INVALID` (BLOCKER) |
| 9 | Option/SKU | `OPTION_REQUIRED`, `OPTION_DUPLICATE` (BLOCKER) |
| 10 | Inventory | `STOCK_NEGATIVE` (BLOCKER), `STOCK_ZERO` (WARNING) |
| 11 | Image | `IMAGE_URL_UNREACHABLE`, `IMAGE_URL_UNSAFE`(SSRF), `MAIN_IMAGE_MISSING` (BLOCKER) |
| 12 | SizeChart | `SIZE_CHART_MISSING`, `SIZE_AXIS_INSUFFICIENT`, `SIZE_UNIT_AMBIGUOUS` (BLOCKER/WARNING) |
| 13 | KC/DualLabel | `KC_MISSING`, `KC_FORMAT_INVALID`, `DUAL_LABEL_MISSING` (BLOCKER — 게시 불가 사유) |
| 14 | AIFittingReadiness | `FITTING_ASSET_INSUFFICIENT`, `FITTING_RIGHTS_NOT_GRANTED` (WARNING → 피팅 비활성) |
| 15 | BusinessPolicy | `POLICY_ENCLOSURE_VIOLATION`, `POLICY_SHIPPER_NAME` (BLOCKER) |
| 16 | DraftCreation | `DRAFT_PERSIST_FAILED` (BLOCKER, commit only) |
| 17 | AuditLog | (내부) |
| 18 | Response | (내부) |
| 19 | **ChannelVariants** (R23 NEW-5 옵션 B) | `UNKNOWN_CHANNEL_KEY`, `CHANNEL_PAYLOAD_INVALID`, `COPY_MISSING`, `IMAGES_MISSING`, `UTM_MISSING`, `PRICING_MISSING`, `PRICING_FEE_RATE_OUT_OF_RANGE`, `POLICY_MISSING` (모두 BLOCKER, stage='BUSINESS_POLICY' 재사용) |

에러코드 문자열은 **안정적 계약**이다. 외부는 `code`로 분기·자동 재수정 로직을 만들 수 있다. 코드 추가는 본 문서 버전 갱신과 함께.

### 19단계 — ChannelVariants 검증 룰 (R23 NEW-5 옵션 B, 사장 lock L42)

`channelVariants` (선택적 필드) 가 설정된 경우만 검증. 미설정/null/빈 객체 → 회귀 0 (skip).

| 검증 항목 | 에러 코드 | 트리거 조건 |
|---|---|---|
| 화이트리스트 키 | `UNKNOWN_CHANNEL_KEY` | 키 ∉ `['coupang', 'smartstore', 'gmarket']` |
| payload 객체 형태 | `CHANNEL_PAYLOAD_INVALID` | payload가 객체 아님 (배열/string/number) |
| 5축 ① copy | `COPY_MISSING` | copy 누락 또는 빈 문자열 |
| 5축 ② images | `IMAGES_MISSING` | images 가 배열 아님 또는 항목 string 아님 |
| 5축 ③ utm | `UTM_MISSING` | utm 누락 또는 빈 문자열 |
| 5축 ④ pricing | `PRICING_MISSING` | pricing 또는 pricing.feeRate (number) 누락 |
| 5축 ④ pricing.feeRate 범위 | `PRICING_FEE_RATE_OUT_OF_RANGE` | feeRate ∉ [0, 0.2] (FEE_RATE_MIN ~ FEE_RATE_MAX) |
| 5축 ⑤ policy | `POLICY_MISSING` | policy.allowAds (boolean) 누락 |

**SSoT**: `server/src/routes/admin/import/pipeline/19-channel-variants.ts` (`validateChannelVariantsStage`).
**type SSoT**: `shared/types/connector-contract.ts` (`ChannelVariantPayload` 5축 + `SalesChannelCode` 3채널 + `CHANNEL_FEE_RATES` + `FEE_RATE_MIN/MAX`).
**운영자 직접 편집**: `PATCH /api/admin/product-drafts/:id` (channelVariants 필드만 갱신, status=READY 한정, AuditLog action=`PRODUCT_DRAFT_CHANNEL_VARIANTS_UPDATE`).

---

## 4. Outbound — Connector Read API (MongPet → 외부)

> 외부의 Creative Growth Studio / Performance Loop가 read-only로 소비. 모두 GET. scope `data:read`(상품) / `metrics:read`(집계).

### 4.1 상품 read 엔드포인트

| Method | Path | scope | 설명 |
|---|---|---|---|
| GET | `/api/connector/products` | `data:read` | 게시 상품 목록(페이지네이션, `?updatedSince=` 증분) |
| GET | `/api/connector/products/:id` | `data:read` | 단건 |
| GET | `/api/connector/products/:id/size-chart` | `data:read` | 사이즈표 |
| GET | `/api/connector/products/:id/fitting-assets` | `data:read` | AI 피팅 자산 (§4.3 이중 게이트) |
| GET | `/api/connector/products/:id/supplier-skus` | `data:read` | SKU(공급가/공급사 PII 제외) |
| GET | `/api/connector/inventory` | `data:read` | 재고(§4.2) |

목록 응답은 `{ success, data: { items[], total, page, limit, totalPages } }`. 노출 대상은 `isActive=true` AND KC 적격 상품만.

### 4.2 응답 화이트리스트 (노출 / 비노출)

직렬화는 **명시적 allow-list**다. 아래 표에 없는 필드는 어떤 신규 컬럼이 추가되어도 자동으로 나가지 않는다.

**상품 (`/products`)**

| 노출 ✅ | 비노출 ❌ (절대) |
|---|---|
| `id`, `name`, `description`, `detailContentMd`, `category`, `kind`, `basePrice`, `isSubscribable`, `kcCertStatus`, `updatedAt` | `adminNote`, `sellerId`, `brandId`, `categoryId`, `compatibilityMatrix`, `popularityScore`, `kcCertNumber` |
| `images[]` { `imageUrl`, `imageType`, `sortOrder`, `colorName` } | 내부 운영 메모/승인 이력 |
| `colors[]` { `name`, `hexCode`, `isAvailable` } | |
| `curation[]` { `markType`, `curatorNote` } (활성 마크) | |

**SKU (`/supplier-skus`)** — 노출: `skuCode`, `status`. ❌ **`supplyPrice`(공급원가)·`supplierSkuCode`·`supplierId`·공급사 `businessName`/`contactEmail` 절대 제외** (마진 역산·공급사 PII 차단).

**재고 (`/inventory`)** — **실수량 노출** (사장 결정 2026-05-22). 응답: `{ productId, optionSku, quantity, updatedAt }`. 외부는 정확한 재고로 품절/광고 집행 판단. 단 공급사 식별자는 비포함.

### 4.3 AI 피팅 자산 (`/fitting-assets`) — 이중 게이트

다음 **둘 다 충족** 시에만 노출 (사장 결정 2026-05-22):

1. `ProductFittingAsset.aiFittingEnabled = true`
2. 해당 공급사 `SupplierContract.aiFittingUsageRights` 동의 = granted

노출 필드: 의류 단독 이미지(`garmentFrontImageUrl` 등), 권장 치수 범위, `fabricTags`, `fitType`. **이는 상품(의류) 자산이며 펫/고객 데이터가 아니다.** 미충족 자산은 `404` 또는 목록에서 제외.

### 4.4 집계 metrics 엔드포인트

| Method | Path | scope | 설명 |
|---|---|---|---|
| GET | `/api/connector/metrics/overview?from&to` | `metrics:read` | 전사 기간 집계 |
| GET | `/api/connector/metrics/products/:id?from&to` | `metrics:read` | 상품 단위 집계 |

**산출 정의** (개인 식별 불가, count/rate/distribution만):

| 지표 | 산출 |
|---|---|
| 피팅 시작 수 | 피팅 시도 전체 count |
| 피팅 완료율 | 성공 완료 / 시작 |
| 펫 등록 수 | 활성 펫 count |
| 장바구니 수 | 상품 담긴 distinct 세션 |
| 구매 수 / 전환율 | 결제완료 주문 / 장바구니 |
| 반품률 | 반품건 / 결제완료 주문 |
| 반품 사유 분포 | 사유 카테고리별 count (특히 `AI_FITTING_MISMATCH` — 외부 Learning Loop 핵심 신호) |

**k-익명성**: 집계 분모/분자가 `MIN_AGG_THRESHOLD`(기본 5) 미만이면 해당 셀은 `null` 또는 `"<5"`로 마스킹. `from`/`to`는 **일(day) 단위 이상**만 허용(시·분 거부). 응답에는 user/pet/order/return의 **어떤 식별자도 포함되지 않는다**(응답 스키마에 식별자 필드 자체가 없음).

응답 예:
```jsonc
{ "success": true, "data": {
  "period": { "from": "2026-11-01", "to": "2026-11-30" },
  "fittingStarts": 1240, "fittingCompletionRate": 0.86,
  "petRegistrations": 530, "addToCart": 410,
  "purchases": 188, "conversionRate": 0.458,
  "returnRate": 0.061,
  "returnReasonDistribution": { "AI_FITTING_MISMATCH": 5, "CHANGE_OF_MIND": 6, "DEFECT": "<5" }
} }
```

---

## 5. 프라이버시 계약 (절대 비공개)

다음은 **어떤 Outbound 엔드포인트로도 제공되지 않으며, 외부가 요청해도 거부된다**:

- 펫 사진 (`Pet.photoUrl`, `PetPhoto.url`)
- **AI 피팅 결과 합성 이미지** (`FittingResult.imageUrl`, `OrderItem.fittingImageUrl`, `CartItem.fittingImageUrl`) — count 집계로만 반영, 이미지 자체 불가
- 고객 개인정보 — 이름·연락처·이메일·주소(`Order.shippingAddress`, `ReturnCase.customerAddr`), userId
- 공급사 원가/연락처 (`SupplierSku.supplyPrice`, 공급사 `businessName`/`contactEmail`)
- 결제·정산 금액 상세, 환불금액

MongPet 측 3중 방어: ① allow-list 직렬화 ② 응답 스키마 `additionalProperties:false` ③ (옵션) `onSend` PII 스캔. `FittingResult`는 connector에서 단건 직렬화 자체를 하지 않는다.

---

## 6. (옵션) Webhook Push — MongPet → 외부

> 기본 연동은 외부의 pull(§4)로 충분. push는 **선택 보강**으로, 외부가 callbackUrl을 등록하면 활성화된다. (사장 결정 2026-05-22: 계약에 명세 포함)

### 6.1 구독 설정 (운영자가 ExternalSourcingProject에 등록)

| 항목 | 설명 |
|---|---|
| `callbackUrl` | 외부 수신 엔드포인트 (HTTPS 필수) |
| `webhookSecret` | push 서명용 (외부가 검증) |
| `subscribedEvents[]` | 구독 이벤트 |

### 6.2 이벤트

| 이벤트 | 발생 | payload (thin) |
|---|---|---|
| `connector.product_published` | 상품 게시 | `{ event, productId, publishedAt }` |
| `connector.import_completed` | import job 완료 | `{ event, jobId, summary }` |

### 6.3 push 규약

- MongPet이 client로서 §1.3과 **동일한 HMAC 방식**으로 서명(`webhookSecret` 사용). 외부가 검증.
- payload는 **ID·메타만**(상품 본문/PII 미포함). 외부는 알림 수신 후 §4 pull API로 실제 데이터를 다시 가져온다(thin notification 원칙).
- 실패 시 exponential backoff 재시도(2/4/8/16s). 외부 callbackUrl은 **2xx 즉시 반환** + 비동기 처리 권장(idempotent 수신).

---

## 7. Scope · Rate Limit · 버전 관리

### 7.1 Scope 매핑

| scope | 허용 라우트 |
|---|---|
| `import:dry-run` | `/import/schema`, `/import/*/dry-run`, `/import/jobs/*`, `/import/errors` (읽기) |
| `import:write` | `/import/product-drafts`(commit), `/import/jobs/*/cancel`, `/rollback` |
| `data:read` | `/connector/products*`, `/connector/inventory` |
| `metrics:read` | `/connector/metrics/*` |

publish(`/product-drafts/:id/publish`)는 외부 scope로 도달 불가 — MongPet 운영자 전용.

### 7.2 Rate Limit (프로젝트 단위, 제안)

| 라우트 그룹 | 한도 | 초과 |
|---|---|---|
| Inbound write (`/product-drafts`, dry-run) | 20/min | `429 RATE_LIMIT` |
| Outbound 목록 (`/products`, `/inventory`) | 60/min | `429 RATE_LIMIT` |
| Outbound 단건 + 서브리소스 | 120/min | `429 RATE_LIMIT` |
| Metrics | 30/min | `429 RATE_LIMIT` |

키는 IP가 아닌 **프로젝트 단위**. `429` 응답에 `Retry-After` 헤더 포함.

### 7.3 버전 관리 (사장 결정 lock L42, 2026-05-24 — 의제 1 = C: deprecated 30일 윈도우 병행)

- `X-MongPet-Schema-Version`로 협상. 미지원 버전 → `SCHEMA_VERSION_UNSUPPORTED`.
- breaking change 또는 additive 확장(R23 channelVariants) 시 새 버전 문자열 발행 + 구버전 deprecated 30일 윈도우 병행 후 차단.
- `GET /import/schema`가 다음 4 필드 반환 → 외부가 자동 동기화 가능:
  - `schemaVersion` (권장 신규): `'2026-06-15'`
  - `supportedVersions` (수용 가능 배열): `['2026-05-22', '2026-06-15']` (D+30 윈도우)
  - `deprecatedVersions` (deprecated 배열): `['2026-05-22']`
  - `deprecationDates` (D-day 매트릭스): `{ '2026-05-22': '2026-07-15' }`
- **30일 윈도우 정책**: 신규 버전 발번 후 30일 동안 구버전 수용. D+30 시점 운영자가 `SUPPORTED_SCHEMA_VERSIONS` 배열에서 구버전 수동 제거 + 본 문서 §9 변경이력 갱신.
- **이중 검증**: importPackageSchema (Zod refine) + handler-level `SUPPORTED_SCHEMA_VERSIONS.includes()` 분기 — defense-in-depth (Zod 우회 시나리오 차단).
- **SSoT 정합**: petshop `shared/types/connector-contract.ts` (`SUPPORTED_SCHEMA_VERSIONS` + `SCHEMA_VERSION_DEPRECATION_DATES` 상수) ↔ CIG OS 측 `mongpet-dropship-os-dev/shared/types/connector-contract.ts` 1:1 mirror.

---

## 8. 표준 응답 포맷

```jsonc
// 성공
{ "success": true,  "data": { ... } }
// 실패
{ "success": false, "error": { "code": "STABLE_CODE", "message": "사람이 읽는 한국어 메시지" } }
// 목록
{ "success": true,  "data": { "items": [...], "total": 0, "page": 1, "limit": 20, "totalPages": 0 } }
```

---

## 9. 변경 이력

| 버전 | 일자 | 변경 |
|---|---|---|
| `2026-05-22` | 2026-05-22 | 최초 계약 확정 (Track 1). 사장 결정: 재고 실수량 노출 / 피팅자산 이중 게이트 / push 옵션 명세 포함 |
| `2026-06-15` (deprecated `2026-05-22` until **2026-07-15**) | 2026-05-24 | **R23 NEW-5 옵션 B — channelVariants 신설** (사장 결정 lock L42, 2026-05-24): 3채널 화이트리스트 (coupang/smartstore/gmarket, R29 합의) + 5축 (copy/images/utm/pricing.feeRate/policy.allowAds) + pipeline 19단계 8 에러 코드 + AuditLog drift α (별 시스템 컨벤션 유지) + SSoT 컴파일 타임 자동 검증 (의제 3 α). 30일 윈도우 병행 (의제 1 C) — `'2026-05-22'` D+30 (2026-07-15) 까지 수용. `GET /schema` 응답에 `supportedVersions` + `deprecatedVersions` + `deprecationDates` 노출. **production DB 마이그 131 적용 의제는 별 PR** (사장 명시 보안 제약 — petshop 운영자 합의 후 T-7 시점). |
| 2026-07-15 (예정) | D+30 | **`'2026-05-22'` deprecated 차단 액션** — `SUPPORTED_SCHEMA_VERSIONS` 배열에서 수동 제거 + 본 문서 §9 갱신. owner-environment-actions.md §15 등재. |

---

## 10. 외부 개발팀 체크리스트

- [ ] MongPet으로부터 `sourceCode` + Bearer Token + HMAC Secret + base URL(staging) 수령
- [ ] 출발 IP를 MongPet `ipAllowlist`에 등록 요청
- [ ] HMAC 서명 생성 구현 (§1.3 canonical) + dry-run으로 검증
- [ ] Export Package 직렬화 (§2.3) — 펫 의류는 사이즈표 4축 필수
- [ ] 에러코드(§3) 기반 재수정 로직
- [ ] (Creative) Outbound read(§4) — 응답 화이트리스트 외 필드 의존 금지
- [ ] (Performance) metrics(§4.4) — k-익명성 마스킹(`null`/`"<5"`) 처리
- [ ] (옵션) callbackUrl 등록 + push 수신 idempotent 처리 (§6)
