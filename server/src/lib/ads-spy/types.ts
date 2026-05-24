/**
 * 광고 spy 어댑터 공용 타입 — Dropispy/Minea/Ecomhunt 다채널 광고 수집 추상화.
 *
 * **R13-2 NEW-3 (2026-05-24, 김태훈)** — gap-analysis-r12 §3 카테고리 신규 NEW-3.
 * 외부 평균 보유율: Dropispy(FB/TT 5천만+), Minea(921M 다채널), Ecomhunt(targeting 제안).
 * → MongPet `ExternalAdSnapshot` 모델 + AdsSpyAdapter 인터페이스 + Mock 구현체.
 *
 * 본 파일은 어댑터 구현 분리(mock/dropispy/minea)에 앞서 데이터 모델 SSoT.
 * 새 어댑터도 본 인터페이스를 그대로 구현 → 라우트(`/api/admin/ads-spy/sync`) 무수정 재사용.
 *
 * ⚠️ 실 API(Dropispy/Minea/Ecomhunt)는 구독·약관·호출 제한 별도 검증 필요.
 *   본 PR 은 `mock` 만 동작 — 실 어댑터는 인터페이스 + 호출 골격(TODO 표식)만 마련.
 *
 * 펫 의류 도메인:
 *   - categoryPath: APPAREL / HARNESS / LEASH / ACCESSORY 4분류 (PRD §1.1 1차 카테고리 펫 의류 중심).
 *   - velocityScore: Dropispy `engagement velocity` 정합 — 인기 상승률 [0, 1].
 *   - isNewEntry: Dropispy `new this week` 정합 — last 7 days 신규 등록 여부.
 */

/** 어댑터 식별자 — DB 영속 시 출처 추적 + 비용 정책 분기. */
export type AdsSpySource = 'dropispy' | 'minea' | 'ecomhunt' | 'mock';

/** 채널 — Prisma enum AdSource 와 1:1 정합 (DB write 시 그대로 매핑). */
export type AdChannel = 'FACEBOOK' | 'INSTAGRAM' | 'THREADS' | 'TIKTOK' | 'PINTEREST';

/**
 * 광고 검색 쿼리 — fetchAds 입력 SSoT.
 *
 * 정합 규약:
 *   - 모든 필드 optional — 가장 광범위 검색 default.
 *   - newOnly=true → last 7 days 신규 등록 광고만 (Dropispy `new this week` 정합).
 *   - minDaysActive: 광고 활성 일수 하한 (검증된 인기 광고 필터).
 *   - limit: default 50, 어댑터별 max 100 권장.
 */
export interface AdSearchQuery {
  /** 키워드 (광고 카피 또는 advertiser 명 포함 매칭). */
  keyword?: string;
  /** 카테고리 (APPAREL/HARNESS/LEASH/ACCESSORY). */
  category?: string;
  /** 채널 (FACEBOOK/INSTAGRAM/THREADS/TIKTOK/PINTEREST). */
  source?: AdChannel;
  /** 활성 일수 하한 (예: 7 = 최소 7일 이상 광고 노출). */
  minDaysActive?: number;
  /** true = last 7 days 신규 등록만 (Dropispy `new this week`). */
  newOnly?: boolean;
  /** 결과 개수 상한 — default 50. */
  limit?: number;
}

/**
 * 외부 광고 단일 결과 — fetchAds 가 반환하는 정규화 데이터.
 *
 * Dropispy/Minea 응답을 본 형태로 변환하여 어댑터간 인터페이스 통일.
 * DB 영속 시 `ExternalAdSnapshot.payload`(JSONB) 에 { copy, imageUrl, videoUrl?, ctaText, landingUrl } 저장.
 * `metrics`(JSONB) 에 ExternalAd.metrics 그대로 저장.
 */
export interface ExternalAd {
  /** 채널 — Prisma AdSource enum 과 정합. */
  source: AdChannel;
  /** 외부 광고 ID — (source, externalAdId) unique 키. */
  externalAdId: string;
  /** 광고주 이름 (UI 표시 + 검색). */
  advertiserName: string;
  /** 광고 카피 본문 (한국어 또는 외국어). */
  copy: string;
  /** 메인 이미지 URL. */
  imageUrl: string;
  /** 영상 광고일 때 URL (선택). */
  videoUrl?: string;
  /** CTA 버튼 텍스트 ("지금 구매", "더 알아보기" 등). */
  ctaText: string;
  /** 클릭 시 이동 URL — 운영자가 출처 검증. */
  landingUrl: string;
  /** 광고가 처음 spy 채널에 감지된 시각. */
  firstSeen: Date;
  /** 가장 최근 noticeable 갱신 시각 (impressions/engagement 변화). */
  lastSeen: Date;
  /** 광고 메트릭 — DB metrics JSONB 매핑. */
  metrics: {
    /** 추정 노출 수 (Dropispy/Minea 가 자체 추정 — 정확치 아님). */
    impressionsEstimate?: number;
    /** 참여율 0~1 (likes+comments+shares / impressions). */
    engagementRate?: number;
    /** 광고 노출 활성 일수 (firstSeen ~ now). */
    activeDays: number;
    /** last 7 days 신규 등록 여부 (Dropispy `new this week`). */
    isNewEntry: boolean;
    /** 인기 상승률 0~1 (Dropispy `engagement velocity` 정합). */
    velocityScore: number;
  };
  /** 카테고리 매칭 (APPAREL/HARNESS/LEASH/ACCESSORY). */
  categoryPath: string[];
}

/**
 * 광고 spy 어댑터 인터페이스 — 모든 데이터 소스가 구현해야 하는 공통 계약.
 *
 * 사용 패턴:
 *   ```typescript
 *   const adapter: AdsSpyAdapter = getAdsSpyAdapter(); // factory
 *   const ads = await adapter.fetchAds({ category: 'APPAREL', newOnly: true, limit: 20 });
 *   for (const ad of ads) {
 *     await prisma.externalAdSnapshot.upsert({ where: { source_externalAdId: ... }, ... });
 *   }
 *   ```
 *
 * 정합 규약: 절대 throw 안 함. 외부 API 실패 시 빈 배열 반환 (fail-safe — trends/competition 정합).
 */
export interface AdsSpyAdapter {
  readonly source: AdsSpySource;

  /**
   * 광고 카드 검색.
   *
   * @param query 검색 조건 — 모두 optional, default 광범위
   * @returns ExternalAd 배열 (0건 = 매치 없음 또는 API 실패 fallback)
   */
  fetchAds(query: AdSearchQuery): Promise<ExternalAd[]>;
}

/** 어댑터 동작 모드 — env `ADS_SPY_ADAPTER_MODE` 로 라우팅 (향후 factory PR). */
export type AdsSpyAdapterMode = 'mock' | 'live';
