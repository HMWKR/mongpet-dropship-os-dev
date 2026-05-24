/**
 * 오너클랜(Ownerclan) Live 어댑터 — domeggook.ts 와 동일 패턴 (인터페이스 + 매핑 스켈레톤).
 *
 * 실 API 호출 본문은 TODO — 사용자가 토큰 발급 + 약관 검토 후 별도 PR.
 * 본 어댑터 생성/사용 자체는 `WHOLESALE_ADAPTER_MODE=live` + `OWNERCLAN_API_KEY` env 검증을 통과해야 한다(factory 책임).
 */
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import type { WholesaleAdapter, WholesaleRawProduct, WholesaleSearchQuery } from './types.js';

export interface OwnerclanConfig {
  /** 오너클랜 API 키 (env `OWNERCLAN_API_KEY`). */
  apiKey: string;
  /** API base URL — 운영 호스트 기본값, env 로 override 가능. */
  baseUrl?: string;
}

const DEFAULT_BASE_URL = 'https://ownerclan.com/api';

export class OwnerclanAdapter implements WholesaleAdapter {
  readonly platform: SourcePlatformCode = 'OWNERCLAN';
  // cfg 는 향후 실 호출 PR 에서 사용 — 현 단계는 보관만.
  protected readonly cfg: Required<OwnerclanConfig>;

  constructor(cfg: OwnerclanConfig) {
    if (!cfg.apiKey) {
      throw new Error('OwnerclanAdapter: apiKey 가 비어있음(factory 검증 누락)');
    }
    this.cfg = { baseUrl: DEFAULT_BASE_URL, ...cfg };
  }

  async search(_query: WholesaleSearchQuery): Promise<WholesaleRawProduct[]> {
    // TODO(live 호출): 오너클랜 search API 호출 — 헤더/페이지네이션/응답 schema 는 API 문서 확정 후
    throw new Error(
      'OwnerclanAdapter.search NOT_IMPLEMENTED — 실 API 호출은 토큰 발급/약관 검증 완료 후 별도 PR (PRD §18, 금지사항 #5)',
    );
  }

  async getProduct(_sourceProductId: string): Promise<WholesaleRawProduct | null> {
    throw new Error(
      'OwnerclanAdapter.getProduct NOT_IMPLEMENTED — 실 API 호출은 토큰 발급/약관 검증 완료 후 별도 PR',
    );
  }

  /**
   * 오너클랜 API 응답 → WholesaleRawProduct 매핑. 실 PR 에서 Zod 검증 + fixture 단위 테스트와 함께 채움.
   *
   * 참고용 매핑 의도 (실 호출 PR 영역):
   *   - sourceUrl: `https://ownerclan.com/V2/product/item.html?prodCode=${raw.prodCode}` (V2 mall 상세)
   *   - imageUrls: [mainImage, ...detailImages] 합본 (운영자 후보 검증 갤러리)
   *   - imageRightsStatus 매핑 (18 lock #4):
   *       raw.imageRights / raw.copyrightStatus 필드 → CLEAR/UNCLEAR/UNKNOWN
   *       필드 부재 시 UNKNOWN (fail-safe 광고 차단). 응답 스키마는 오너클랜 API 문서 확정 후 갱신.
   *   - descriptionRightsStatus 매핑 (R10 Phase 1, 임채원 — 18 lock #4 운영 강화):
   *       이미지 권리와 *별도 차원*. 오너클랜 상세설명(HTML 본문) 카피라이트는 제조사 보유인 경우 빈번 →
   *       도매처가 카피라이트 보유 안 하면 UNCLEAR. 양쪽 권리 모두 광고 게시 전 별도 검증 필수.
   *       raw.descriptionRights / raw.copyrightOwnership 필드(추정) → CLEAR/UNCLEAR/UNKNOWN.
   *       필드 부재 시 UNKNOWN (fail-safe 광고 차단). TODO: 토큰 발급 후 실 응답 필드명 확정.
   *   - description 매핑 (R29 Phase 2.5, 송민호, 2026-05-24):
   *       오너클랜 API 응답의 `raw.description` 또는 `raw.detailMarkdown` (V2 mall 추정) → 그대로 또는 markdown 변환.
   *       petshop ExportPackageItem.product.descriptionMarkdown 정합. 미수신 시 undefined.
   *       FE candidate detail page 의 description section 데이터 source (react-markdown + rehype-sanitize XSS 보호).
   *       TODO: 토큰 발급 후 실 응답 필드명 확정 + HTML 인 경우 turndown 등으로 markdown 변환.
   */
  static mapResponseToRawProduct(_raw: unknown): WholesaleRawProduct {
    throw new Error('OwnerclanAdapter.mapResponseToRawProduct NOT_IMPLEMENTED — 응답 스키마 확정 후 작성');
  }
}
