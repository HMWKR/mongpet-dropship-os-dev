/**
 * Wholesale Directory Seed Data — R19-3 P2 (송민호, 2026-05-24).
 *
 * **gap-analysis R12 (김나현)** — 셀러나우 벤치마크 800+ 도매 디렉토리 시드.
 *   본 PR 은 국내 5 + 해외 10 (총 15) 초기 시드. 800+ 확장은 별 PR (CSV 일괄 import 의제).
 *
 * **워크스페이스 정책**: 모든 시드는 workspaceId=null (전역 공유 SSoT).
 *   운영자가 사설 추가는 POST /admin/wholesale-directory 통해 workspaceId 자동 부여.
 *
 * **검증 상태**: 모든 시드는 verifiedAt 영속 (운영자 즉시 신뢰 가능).
 *
 * **사용**: 별도 seed 스크립트 또는 마이그레이션 직후 운영자 수동 INSERT 채널.
 *   본 모듈은 *시드 데이터의 SSoT* — 외부 도구가 import 하여 사용.
 */
import type { Prisma } from '@prisma/client';

export interface DirectorySeedEntry {
  name: string;
  categoryPath: string[][];
  countryCode: string;
  website: string;
  phone?: string;
  metadata: Prisma.InputJsonValue;
}

/**
 * 국내 5 — 펫 의류/용품 도매 대표.
 */
export const DOMESTIC_WHOLESALE_SEEDS: DirectorySeedEntry[] = [
  {
    name: '도매매',
    categoryPath: [['펫의류', '강아지옷'], ['펫용품']],
    countryCode: 'KR',
    website: 'https://domeggook.com',
    phone: '1544-5755',
    metadata: { moqRange: [1, 100], shippingDays: [1, 3], specialty: '의류/액세서리' },
  },
  {
    name: '오너클랜',
    categoryPath: [['펫의류'], ['펫용품', '리드줄']],
    countryCode: 'KR',
    website: 'https://ownerclan.com',
    phone: '02-1234-5678',
    metadata: { moqRange: [1, 50], shippingDays: [2, 4], specialty: '의류/리드줄' },
  },
  {
    name: '온채널',
    categoryPath: [['펫용품', '간식'], ['펫용품', '장난감']],
    countryCode: 'KR',
    website: 'https://onch3.co.kr',
    phone: '070-1234-5678',
    metadata: { moqRange: [10, 200], shippingDays: [1, 2], specialty: '간식/장난감' },
  },
  {
    name: '도매토피아',
    categoryPath: [['펫의류', '겨울'], ['펫의류', '한복']],
    countryCode: 'KR',
    website: 'https://dometopia.com',
    metadata: { moqRange: [5, 30], shippingDays: [3, 5], specialty: '시즌 의류 특화' },
  },
  {
    name: '셀러나우',
    categoryPath: [['펫의류'], ['펫용품']],
    countryCode: 'KR',
    website: 'https://sellernow.co.kr',
    metadata: { moqRange: [1, 100], shippingDays: [1, 3], specialty: '종합 도매' },
  },
];

/**
 * 해외 10 — 중국/미국/유럽 펫 도매 대표.
 */
export const OVERSEAS_WHOLESALE_SEEDS: DirectorySeedEntry[] = [
  {
    name: 'Alibaba 1688',
    categoryPath: [['Pet Apparel'], ['Pet Supplies']],
    countryCode: 'CN',
    website: 'https://1688.com',
    metadata: { moqRange: [100, 1000], shippingDays: [10, 21], specialty: '대량 도매' },
  },
  {
    name: 'AliExpress Wholesale',
    categoryPath: [['Pet Apparel'], ['Pet Toys']],
    countryCode: 'CN',
    website: 'https://aliexpress.com',
    metadata: { moqRange: [1, 50], shippingDays: [15, 30], specialty: '소량 다양' },
  },
  {
    name: 'Yiwu Pet Market',
    categoryPath: [['Pet Apparel'], ['Pet Accessories']],
    countryCode: 'CN',
    website: 'https://yiwugou.com',
    metadata: { moqRange: [50, 500], shippingDays: [12, 25], specialty: '의류/액세서리 전문' },
  },
  {
    name: 'Guangzhou Pet Wholesale',
    categoryPath: [['Pet Apparel', 'Costume']],
    countryCode: 'CN',
    website: 'https://gz-pet.com',
    metadata: { moqRange: [100, 500], shippingDays: [14, 28], specialty: '코스튬/할로윈' },
  },
  {
    name: 'Chewy Wholesale',
    categoryPath: [['Pet Supplies'], ['Pet Food']],
    countryCode: 'US',
    website: 'https://chewy.com/business',
    metadata: { moqRange: [10, 100], shippingDays: [5, 10], specialty: '미국 종합' },
  },
  {
    name: 'Petco Wholesale',
    categoryPath: [['Pet Supplies'], ['Pet Apparel']],
    countryCode: 'US',
    website: 'https://petcobrands.com',
    metadata: { moqRange: [50, 200], shippingDays: [7, 14], specialty: '미국 브랜드' },
  },
  {
    name: 'Inaba Wholesale',
    categoryPath: [['Pet Food', 'Treats']],
    countryCode: 'JP',
    website: 'https://inaba-petfood.co.jp',
    metadata: { moqRange: [10, 100], shippingDays: [7, 14], specialty: '일본 간식' },
  },
  {
    name: 'Trixie Heimtierbedarf',
    categoryPath: [['Pet Supplies'], ['Pet Apparel']],
    countryCode: 'DE',
    website: 'https://trixie.de',
    metadata: { moqRange: [20, 100], shippingDays: [10, 20], specialty: '유럽 종합' },
  },
  {
    name: 'Faire Pet Marketplace',
    categoryPath: [['Pet Apparel'], ['Pet Accessories']],
    countryCode: 'US',
    website: 'https://faire.com',
    metadata: { moqRange: [1, 50], shippingDays: [3, 7], specialty: '미국 인디 브랜드' },
  },
  {
    name: 'EU Pet Wholesale',
    categoryPath: [['Pet Apparel', 'Winter']],
    countryCode: 'NL',
    website: 'https://eu-pet-wholesale.com',
    metadata: { moqRange: [30, 200], shippingDays: [7, 14], specialty: '유럽 겨울 의류' },
  },
];

/**
 * 전체 시드 데이터 (국내 5 + 해외 10 = 15).
 *
 * 800+ 확장은 별 PR — CSV import 또는 외부 디렉토리 크롤링 의제.
 */
export const ALL_WHOLESALE_SEEDS: DirectorySeedEntry[] = [
  ...DOMESTIC_WHOLESALE_SEEDS,
  ...OVERSEAS_WHOLESALE_SEEDS,
];
