/**
 * 도매 Mock 어댑터 — 도매매/오너클랜 fixture (1차 카테고리 = 펫 의류, 18 lock #1).
 *
 * `WHOLESALE_ADAPTER_MODE=mock` (default) 일 때 factory 가 반환하는 어댑터다.
 * 모든 fixture 는 `isMock: true` 로 태깅하여 WholesaleSkuSnapshot.isMock 으로 영속 — 실제 데이터로
 * 오인되지 않도록 한다(PRD 금지사항 #5).
 *
 * **풍부화 정책 (2026-05-24, 송민호)**:
 *   - `imageUrls` (다중) + `sourceUrl` (원본 상세페이지) 표준 채움 → 운영자 후보 검증 채널 확보.
 *   - `imageRightsStatus` 다양화 (CLEAR/UNCLEAR/UNKNOWN) → 18 lock #4 ("권리 불명확 SKU 광고 금지")
 *     검증 시뮬레이션. SkuAdEligibility Gate 통합 후 fixture 가 그대로 게이트 테스트 데이터로 재사용.
 *   - 이미지/URL 도메인은 *실 도매매·오너클랜 형식* 모사:
 *       - 도매매:   https://domeggook.com/main/product/product.php?no={id} (정식 상세 URL 패턴)
 *                  https://image.domeggook.com/{id}/{n}.jpg
 *       - 오너클랜: https://ownerclan.com/V2/product/item.html?prodCode={code}
 *                  https://image.ownerclan.com/data/item/{code}/{n}.jpg
 *     단, `.test` TLD 가 아닌 실 도메인을 fixture 에 박으면 외부 의존 오인 위험 — 본 fixture 는
 *     `.test` 서픽스로 명시(isMock:true 표식과 정합). 실 도메인 형식은 *경로 패턴만* 모사.
 */
import crypto from 'node:crypto';
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import type {
  WholesaleAdapter,
  WholesaleRawProduct,
  WholesaleSearchQuery,
} from './types.js';

// R11-2 P1-1 — 가격 이력 해시 fixture 헬퍼.
// sha256(sourceSkuCode + '-pricehist-v1') 으로 fixture 결정적 해시 생성.
// 실 어댑터는 최근 7일 가격 배열을 sha256 — 본 fixture 는 *형식 정합* 시뮬레이션.
function mockPriceHistoryHash(sourceSkuCode: string): string {
  return crypto.createHash('sha256').update(`${sourceSkuCode}-pricehist-v1`).digest('hex');
}

// ─── R13-1 (2026-05-24, 오승현) ─────────────────────────────────────────────
// MOCK-FIXTURE-EXTERNAL-IMAGE-DNS-LIVE-RECURRENCE 결함 해소.
//
// **배경**: 기존 fixture 의 mainImageUrl/detailImageUrls/imageUrls 가 도매매·오너클랜 외부 호스트
//   (image.domeggook.com / image.ownerclan.com) URL 이었음. E2E 환경에서 DNS 해소 안 됨 →
//   `net::ERR_NAME_NOT_RESOLVED` 콘솔 에러 누적 → sourcing/candidates spec console guard fail.
//
// **해결**: 8개 fixture 각각에 인라인 SVG data URI (base64) 부여. 외부 호스트 의존 0.
//   각 SVG 는 100×100, 단색 배경 + 상품 라벨 4글자 (COAT/HARN/RAIN/SHOE/BAND/KNIT/LEASH/VEST).
//   운영 영향 0 (mock 환경 한정, real-adapter 도입 시 실 호스트 사용).
//   detailImageUrls/imageUrls 도 같은 data URI 로 통일 (1상품 = 1대표 이미지) — 외부 호스트 0.
//
// **자기합리화 회피**: "외부 이미지 결함은 production 무관이니 글로벌 IGNORABLE 추가" 회피 →
//   data URI 인라인이 정공법. R10 #3-5 / R12 결함 #3 누적 미해소 결함 종결.
const MOCK_IMAGE_DG_1001 =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiNhNzhiZmEiLz48dGV4dCB4PSI1MCIgeT0iNTgiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5DT0FUPC90ZXh0Pjwvc3ZnPg==';
const MOCK_IMAGE_DG_1002 =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiNmYjkyM2MiLz48dGV4dCB4PSI1MCIgeT0iNTgiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5IQVJOPC90ZXh0Pjwvc3ZnPg==';
const MOCK_IMAGE_DG_1003 =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiNmYmJmMjQiLz48dGV4dCB4PSI1MCIgeT0iNTgiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5SQUlOPC90ZXh0Pjwvc3ZnPg==';
const MOCK_IMAGE_DG_1004 =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiMzNGQzOTkiLz48dGV4dCB4PSI1MCIgeT0iNTgiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5TSE9FPC90ZXh0Pjwvc3ZnPg==';
const MOCK_IMAGE_DG_1005 =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiMyMmQzZWUiLz48dGV4dCB4PSI1MCIgeT0iNTgiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5CQU5EPC90ZXh0Pjwvc3ZnPg==';
const MOCK_IMAGE_OC_2001 =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiNmNDcyYjYiLz48dGV4dCB4PSI1MCIgeT0iNTgiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5LTklUPC90ZXh0Pjwvc3ZnPg==';
const MOCK_IMAGE_OC_2002 =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiM5NGEzYjgiLz48dGV4dCB4PSI1MCIgeT0iNTgiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5MRUFTSDwvdGV4dD48L3N2Zz4=';
const MOCK_IMAGE_OC_2003 =
  'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMDAiIGZpbGw9IiNjMDg0ZmMiLz48dGV4dCB4PSI1MCIgeT0iNTgiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjE0IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5WRVNUPC90ZXh0Pjwvc3ZnPg==';

// ─── 도매매 mock fixture ──────────────────────────────────────────────────────
//
// 5개 fixture 로 풍부화 (기존 2개 → 5개) — keyword 필터 회귀 + imageRightsStatus 다양성 확보.
// imageUrls 는 3~5장으로 유지 (실 도매매 상세페이지 평균 컷 수).
//
// **권리 메타 5분포 적용 (2026-05-24, 임채원 R10 Phase 1)** — imageRightsStatus + descriptionRightsStatus
// 두 권리를 별도 차원으로 분리하여 18 lock #4 운영 강화 + 통합 필터 검증 시드.
//
// 총 8 fixture (도매매 5 + 오너클랜 3) 기준 5분포 매핑:
//   - imgC + descC (양쪽 명확, 즉시 광고 가능)            : 3건 (37.5%) → DG-1001, DG-1003, OC-2001
//   - imgC + descU (이미지 OK, 상세설명 권리 불명)         : 2건 (25%)   → DG-1002, OC-2003
//   - imgU + descC (드물지만 가능 — 이미지만 차단)          : 1건 (12.5%) → OC-2002
//   - imgU + descU (양쪽 불명, 광고 전면 차단)             : 1건 (12.5%) → DG-1005
//   - 양쪽 UNKNOWN (조사 미완 — fail-safe 차단)            : 1건 (12.5%) → DG-1004
const MOCK_DOMEGGOOK: WholesaleRawProduct[] = [
  {
    platform: 'DOMEGGOOK',
    sourceProductId: 'dg-1001',
    sourceSkuCode: 'DG-COAT-001',
    sourceProductUrl: 'https://domeggook.com/main/product/product.php?no=1001',
    sourceUrl: 'https://domeggook.com/main/product/product.php?no=1001',
    title: '강아지 패딩 코트 겨울 방한',
    categoryPath: ['DOG', 'APPAREL', 'WINTER'],
    supplyPrice: 8500,
    shippingFee: 2500,
    // R13-1 (2026-05-24) MOCK-FIXTURE-EXTERNAL-IMAGE-DNS 해소 — 외부 호스트 → data URI SVG.
    mainImageUrl: MOCK_IMAGE_DG_1001,
    detailImageUrls: [MOCK_IMAGE_DG_1001, MOCK_IMAGE_DG_1001, MOCK_IMAGE_DG_1001],
    imageUrls: [MOCK_IMAGE_DG_1001, MOCK_IMAGE_DG_1001, MOCK_IMAGE_DG_1001, MOCK_IMAGE_DG_1001],
    imageRightsStatus: 'CLEAR', // 도매처 사용권 명확 → 광고 게시 가능
    descriptionRightsStatus: 'CLEAR', // 5분포 #1 (imgC+descC) — 양쪽 명확 즉시 광고 가능
    // R11-2 P1-1 공급자 메타 (한국/서울 50% — 1/4)
    supplierLocation: '한국/서울',
    shippingDays: { min: 1, max: 3 }, // 국내 1~3일
    minOrderQty: 1, // 위탁(드롭십) — 분포 60% 중 1/5
    supplierVerified: true, // 검증 75% — 1/6
    supplierRating: 4.8, // 평균 4.2 분포
    priceHistoryHash: mockPriceHistoryHash('DG-COAT-001'),
    options: [
      { color: '베이지', size: 'S', supplyPrice: 8500, stock: 50 },
      { color: '베이지', size: 'M', supplyPrice: 8500, stock: 30 },
      { color: '카키', size: 'M', supplyPrice: 8500, stock: 20 },
    ],
    material: '폴리에스터 100%',
    manufacturer: 'OEM 제조',
    countryOfOrigin: '중국',
    kcNumber: null,
    isMock: true,
  },
  {
    platform: 'DOMEGGOOK',
    sourceProductId: 'dg-1002',
    sourceSkuCode: 'DG-HARNESS-002',
    sourceProductUrl: 'https://domeggook.com/main/product/product.php?no=1002',
    sourceUrl: 'https://domeggook.com/main/product/product.php?no=1002',
    title: '반려견 하네스 가슴줄 산책',
    categoryPath: ['DOG', 'HARNESS'],
    supplyPrice: 5200,
    shippingFee: 2500,
    mainImageUrl: MOCK_IMAGE_DG_1002,
    detailImageUrls: [MOCK_IMAGE_DG_1002, MOCK_IMAGE_DG_1002],
    imageUrls: [MOCK_IMAGE_DG_1002, MOCK_IMAGE_DG_1002, MOCK_IMAGE_DG_1002],
    // R10 Phase 1 조정 — 5분포 매핑(imgC+descU 25%) 충족을 위해 UNCLEAR→CLEAR.
    // 기존 sourcing-images.test.ts 의 분포 단언(Set.has('UNCLEAR')) 은 DG-1005 가 UNCLEAR 유지하므로 회귀 0.
    imageRightsStatus: 'CLEAR',
    descriptionRightsStatus: 'UNCLEAR', // 5분포 #2 (imgC+descU) — 이미지 OK 그러나 상세설명 권리 불명
    // R11-2 P1-1 공급자 메타 (한국/서울 50% — 2/4)
    supplierLocation: '한국/서울',
    shippingDays: { min: 1, max: 3 },
    minOrderQty: 1, // 위탁 — 분포 2/5
    supplierVerified: true, // 검증 — 2/6
    supplierRating: 4.5,
    priceHistoryHash: mockPriceHistoryHash('DG-HARNESS-002'),
    options: [
      { color: '레드', size: 'S', supplyPrice: 5200, stock: 80 },
      { color: '블랙', size: 'M', supplyPrice: 5200, stock: 60 },
    ],
    material: '나일론',
    manufacturer: 'OEM 제조',
    countryOfOrigin: '중국',
    kcNumber: null,
    isMock: true,
  },
  {
    platform: 'DOMEGGOOK',
    sourceProductId: 'dg-1003',
    sourceSkuCode: 'DG-RAIN-003',
    sourceProductUrl: 'https://domeggook.com/main/product/product.php?no=1003',
    sourceUrl: 'https://domeggook.com/main/product/product.php?no=1003',
    title: '강아지 우비 레인코트 방수',
    categoryPath: ['DOG', 'APPAREL', 'RAINWEAR'],
    supplyPrice: 4800,
    shippingFee: 2500,
    mainImageUrl: MOCK_IMAGE_DG_1003,
    detailImageUrls: [
      MOCK_IMAGE_DG_1003,
      MOCK_IMAGE_DG_1003,
      MOCK_IMAGE_DG_1003,
      MOCK_IMAGE_DG_1003,
    ],
    imageUrls: [
      MOCK_IMAGE_DG_1003,
      MOCK_IMAGE_DG_1003,
      MOCK_IMAGE_DG_1003,
      MOCK_IMAGE_DG_1003,
      MOCK_IMAGE_DG_1003,
    ],
    imageRightsStatus: 'CLEAR',
    descriptionRightsStatus: 'CLEAR', // 5분포 #1 (imgC+descC) — 양쪽 명확
    // R11-2 P1-1 공급자 메타 (한국/서울 50% — 3/4)
    supplierLocation: '한국/서울',
    shippingDays: { min: 1, max: 3 },
    minOrderQty: 10, // 사입 분포 30% 중 1/2
    supplierVerified: true, // 검증 — 3/6
    supplierRating: 4.2, // 평균 4.2
    priceHistoryHash: mockPriceHistoryHash('DG-RAIN-003'),
    options: [
      { color: '옐로우', size: 'S', supplyPrice: 4800, stock: 100 },
      { color: '옐로우', size: 'M', supplyPrice: 4800, stock: 70 },
      { color: '옐로우', size: 'L', supplyPrice: 4800, stock: 30 },
    ],
    material: 'PVC 코팅 폴리에스터',
    manufacturer: 'OEM 제조',
    countryOfOrigin: '중국',
    kcNumber: null,
    isMock: true,
  },
  {
    platform: 'DOMEGGOOK',
    sourceProductId: 'dg-1004',
    sourceSkuCode: 'DG-SHOE-004',
    sourceProductUrl: 'https://domeggook.com/main/product/product.php?no=1004',
    sourceUrl: 'https://domeggook.com/main/product/product.php?no=1004',
    title: '강아지 신발 미끄럼방지 부츠',
    categoryPath: ['DOG', 'ACCESSORY', 'SHOES'],
    supplyPrice: 3500,
    shippingFee: 2500,
    mainImageUrl: MOCK_IMAGE_DG_1004,
    detailImageUrls: [MOCK_IMAGE_DG_1004, MOCK_IMAGE_DG_1004, MOCK_IMAGE_DG_1004],
    imageUrls: [MOCK_IMAGE_DG_1004, MOCK_IMAGE_DG_1004, MOCK_IMAGE_DG_1004, MOCK_IMAGE_DG_1004],
    imageRightsStatus: 'UNKNOWN', // 권리 조사 미완료 → UNCLEAR 와 동일 차단 (fail-safe)
    descriptionRightsStatus: 'UNKNOWN', // 5분포 #5 (양쪽 UNKNOWN) — 조사 미완 fail-safe 차단
    // R11-2 P1-1 공급자 메타 (한국/부산 25% — 1/2)
    supplierLocation: '한국/부산',
    shippingDays: { min: 1, max: 3 }, // 국내 동일 1~3일
    minOrderQty: 1, // 위탁 — 분포 3/5
    supplierVerified: false, // 미검증 25% — 1/2
    supplierRating: 3.1, // 보통 등급
    priceHistoryHash: mockPriceHistoryHash('DG-SHOE-004'),
    options: [
      { color: '블랙', size: 'XS', supplyPrice: 3500, stock: 200 },
      { color: '블랙', size: 'S', supplyPrice: 3500, stock: 150 },
    ],
    material: '실리콘',
    manufacturer: 'OEM 제조',
    countryOfOrigin: '중국',
    kcNumber: null,
    isMock: true,
  },
  {
    platform: 'DOMEGGOOK',
    sourceProductId: 'dg-1005',
    sourceSkuCode: 'DG-BANDANA-005',
    sourceProductUrl: 'https://domeggook.com/main/product/product.php?no=1005',
    sourceUrl: 'https://domeggook.com/main/product/product.php?no=1005',
    title: '강아지 반다나 스카프 액세서리',
    categoryPath: ['DOG', 'ACCESSORY', 'BANDANA'],
    supplyPrice: 1800,
    shippingFee: 2500,
    mainImageUrl: MOCK_IMAGE_DG_1005,
    detailImageUrls: [MOCK_IMAGE_DG_1005, MOCK_IMAGE_DG_1005],
    imageUrls: [MOCK_IMAGE_DG_1005, MOCK_IMAGE_DG_1005, MOCK_IMAGE_DG_1005],
    imageRightsStatus: 'UNCLEAR',
    descriptionRightsStatus: 'UNCLEAR', // 5분포 #4 (imgU+descU) — 양쪽 불명 광고 전면 차단
    // R11-2 P1-1 공급자 메타 (China/Yiwu 15% — 1/1)
    supplierLocation: 'China/Yiwu',
    shippingDays: { min: 5, max: 14 }, // 해외(중국) 직배 5~14일
    minOrderQty: 50, // 대량 도매 분포 10% — 1/1
    supplierVerified: false, // 미검증 25% — 2/2
    supplierRating: 3.8,
    priceHistoryHash: mockPriceHistoryHash('DG-BANDANA-005'),
    options: [
      { color: '체크', size: 'FREE', supplyPrice: 1800, stock: 500 },
      { color: '도트', size: 'FREE', supplyPrice: 1800, stock: 300 },
    ],
    material: '면 100%',
    manufacturer: 'OEM 제조',
    countryOfOrigin: '중국',
    kcNumber: null,
    isMock: true,
  },
];

// ─── 오너클랜 mock fixture ─────────────────────────────────────────────────────
//
// 3개 fixture (기존 1개 → 3개). imageRightsStatus 분포: CLEAR×2 / UNCLEAR×1.
// 오너클랜 상세 URL 패턴은 V2 mall 의 item.html?prodCode={code} 모사.
//
// R10 Phase 1 — descriptionRightsStatus 추가 (5분포 매핑):
//   - OC-2001 imgC+descC #3 (양쪽 명확)
//   - OC-2002 imgU+descC #1 (드물지만 가능 — 상세설명만 OK)
//   - OC-2003 imgC+descU #2 (이미지 OK, 상세설명 권리 불명)
const MOCK_OWNERCLAN: WholesaleRawProduct[] = [
  {
    platform: 'OWNERCLAN',
    sourceProductId: 'oc-2001',
    sourceSkuCode: 'OC-KNIT-001',
    sourceProductUrl: 'https://ownerclan.com/V2/product/item.html?prodCode=oc-2001',
    sourceUrl: 'https://ownerclan.com/V2/product/item.html?prodCode=oc-2001',
    title: '강아지 니트 스웨터 가을겨울',
    categoryPath: ['DOG', 'APPAREL', 'KNIT'],
    supplyPrice: 6800,
    shippingFee: 3000,
    mainImageUrl: MOCK_IMAGE_OC_2001,
    detailImageUrls: [MOCK_IMAGE_OC_2001, MOCK_IMAGE_OC_2001, MOCK_IMAGE_OC_2001],
    imageUrls: [MOCK_IMAGE_OC_2001, MOCK_IMAGE_OC_2001, MOCK_IMAGE_OC_2001, MOCK_IMAGE_OC_2001],
    imageRightsStatus: 'CLEAR',
    descriptionRightsStatus: 'CLEAR', // 5분포 #1 (imgC+descC) — 양쪽 명확
    // R11-2 P1-1 공급자 메타 (한국/서울 50% — 4/4 — 완성)
    supplierLocation: '한국/서울',
    shippingDays: { min: 1, max: 3 },
    minOrderQty: 1, // 위탁 — 분포 4/5
    supplierVerified: true, // 검증 — 4/6
    supplierRating: 4.7,
    priceHistoryHash: mockPriceHistoryHash('OC-KNIT-001'),
    options: [
      { color: '아이보리', size: 'S', supplyPrice: 6800, stock: 40 },
      { color: '브라운', size: 'L', supplyPrice: 7200, stock: 15 },
    ],
    material: '아크릴 혼방',
    manufacturer: 'OEM 제조',
    countryOfOrigin: '중국',
    kcNumber: null,
    isMock: true,
  },
  {
    platform: 'OWNERCLAN',
    sourceProductId: 'oc-2002',
    sourceSkuCode: 'OC-LEASH-002',
    sourceProductUrl: 'https://ownerclan.com/V2/product/item.html?prodCode=oc-2002',
    sourceUrl: 'https://ownerclan.com/V2/product/item.html?prodCode=oc-2002',
    title: '강아지 리드줄 산책용 자동 줄',
    categoryPath: ['DOG', 'LEASH'],
    supplyPrice: 7500,
    shippingFee: 3000,
    mainImageUrl: MOCK_IMAGE_OC_2002,
    detailImageUrls: [MOCK_IMAGE_OC_2002, MOCK_IMAGE_OC_2002],
    imageUrls: [MOCK_IMAGE_OC_2002, MOCK_IMAGE_OC_2002, MOCK_IMAGE_OC_2002],
    imageRightsStatus: 'UNCLEAR', // 권리 표기 모호 → 광고 차단 (18 lock #4)
    descriptionRightsStatus: 'CLEAR', // 5분포 #3 (imgU+descC) — 상세설명만 권리 명확
    // R11-2 P1-1 공급자 메타 (한국/부산 25% — 2/2 — 완성)
    supplierLocation: '한국/부산',
    shippingDays: { min: 1, max: 3 },
    minOrderQty: 10, // 사입 분포 30% — 2/2 — 완성
    supplierVerified: true, // 검증 — 5/6
    supplierRating: 4.0,
    priceHistoryHash: mockPriceHistoryHash('OC-LEASH-002'),
    options: [
      { color: '블랙', size: 'M', supplyPrice: 7500, stock: 90 },
      { color: '네이비', size: 'M', supplyPrice: 7500, stock: 60 },
    ],
    material: '나일론 + ABS 플라스틱',
    manufacturer: 'OEM 제조',
    countryOfOrigin: '중국',
    kcNumber: null,
    isMock: true,
  },
  {
    platform: 'OWNERCLAN',
    sourceProductId: 'oc-2003',
    sourceSkuCode: 'OC-VEST-003',
    sourceProductUrl: 'https://ownerclan.com/V2/product/item.html?prodCode=oc-2003',
    sourceUrl: 'https://ownerclan.com/V2/product/item.html?prodCode=oc-2003',
    title: '강아지 조끼 패딩 베스트 봄가을',
    categoryPath: ['DOG', 'APPAREL', 'VEST'],
    supplyPrice: 5500,
    shippingFee: 3000,
    mainImageUrl: MOCK_IMAGE_OC_2003,
    detailImageUrls: [
      MOCK_IMAGE_OC_2003,
      MOCK_IMAGE_OC_2003,
      MOCK_IMAGE_OC_2003,
      MOCK_IMAGE_OC_2003,
    ],
    imageUrls: [
      MOCK_IMAGE_OC_2003,
      MOCK_IMAGE_OC_2003,
      MOCK_IMAGE_OC_2003,
      MOCK_IMAGE_OC_2003,
      MOCK_IMAGE_OC_2003,
    ],
    imageRightsStatus: 'CLEAR',
    descriptionRightsStatus: 'UNCLEAR', // 5분포 #2 (imgC+descU) — 상세설명 권리만 불명
    // R11-2 P1-1 공급자 메타 (China/Guangzhou 10% — 1/1)
    supplierLocation: 'China/Guangzhou',
    shippingDays: { min: 5, max: 14 }, // 해외(중국) 직배 5~14일
    minOrderQty: 1, // 위탁 — 분포 5/5 — 완성
    supplierVerified: true, // 검증 — 6/6 — 완성
    supplierRating: 4.6,
    priceHistoryHash: mockPriceHistoryHash('OC-VEST-003'),
    options: [
      { color: '핑크', size: 'S', supplyPrice: 5500, stock: 70 },
      { color: '핑크', size: 'M', supplyPrice: 5500, stock: 50 },
      { color: '그레이', size: 'M', supplyPrice: 5500, stock: 40 },
      { color: '그레이', size: 'L', supplyPrice: 5500, stock: 25 },
    ],
    material: '폴리에스터 + 솜 충전재',
    manufacturer: 'OEM 제조',
    countryOfOrigin: '중국',
    kcNumber: null,
    isMock: true,
  },
];

abstract class BaseMockAdapter implements WholesaleAdapter {
  abstract readonly platform: SourcePlatformCode;
  protected abstract fixtures: WholesaleRawProduct[];

  async search(query: WholesaleSearchQuery): Promise<WholesaleRawProduct[]> {
    let results = [...this.fixtures];
    if (query.keyword) {
      const kw = query.keyword.toLowerCase();
      results = results.filter((p) => p.title.toLowerCase().includes(kw));
    }
    if (query.categoryPath && query.categoryPath.length > 0) {
      results = results.filter((p) =>
        query.categoryPath!.every((c, i) => p.categoryPath[i] === c),
      );
    }
    if (query.minSupplyPrice !== undefined) {
      results = results.filter((p) => p.supplyPrice >= query.minSupplyPrice!);
    }
    if (query.maxSupplyPrice !== undefined) {
      results = results.filter((p) => p.supplyPrice <= query.maxSupplyPrice!);
    }
    return query.limit ? results.slice(0, query.limit) : results;
  }

  async getProduct(sourceProductId: string): Promise<WholesaleRawProduct | null> {
    return this.fixtures.find((p) => p.sourceProductId === sourceProductId) ?? null;
  }
}

export class MockDomeggookAdapter extends BaseMockAdapter {
  readonly platform: SourcePlatformCode = 'DOMEGGOOK';
  protected fixtures = MOCK_DOMEGGOOK;
}

export class MockOwnerclanAdapter extends BaseMockAdapter {
  readonly platform: SourcePlatformCode = 'OWNERCLAN';
  protected fixtures = MOCK_OWNERCLAN;
}
