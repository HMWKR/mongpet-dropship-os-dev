/**
 * 도매매(Domeggook) Live 어댑터 — 실 API 호출 골격 (Phase 0: 인터페이스 + 매핑 스켈레톤).
 *
 * ⚠️ **본 어댑터는 아직 실 호출하지 않는다.** factory 가 `WHOLESALE_ADAPTER_MODE=live` 로 호출하면
 *    인스턴스화는 가능하나 `search()`/`getProduct()` 는 명시적으로 `Error('NOT_IMPLEMENTED — ...')` 를 throw 하여
 *    "실 토큰·약관 검증 전 호출"을 fail-fast 로 차단한다(PRD 금지사항 #5).
 *
 * **현재 단계의 책임 (인터페이스 + 매핑 함수만)**:
 *   1) 생성자에서 env(`DOMEGGOOK_API_KEY` 등) 를 받아 보관(검증은 factory 가 수행 — 누락 시 어댑터 생성 자체 거부).
 *   2) `mapResponseToRawProduct()` — 도매매 API 응답(JSON) → 공용 `WholesaleRawProduct` 매핑 함수(TODO 영역).
 *      실제 응답 스키마는 API 문서 확정 후 정의. 현 단계는 시그니처와 필드 매핑 의도만 명시.
 *   3) `search()`/`getProduct()` 본문은 TODO + Error throw — 실 호출(`fetch` + Authorization 헤더 + 페이지네이션
 *      + retry/backoff) 은 사용자가 토큰 발급 + 약관 검토 후 별도 PR.
 *
 * **장기적 결정 근거**:
 *   - "Mock 만 있고 live 골격 0" 상태에서 토큰 발급 후 별도 PR 작성 시, 인터페이스·매핑·env 키 이름·factory
 *     라우팅 같은 *기반 결정* 을 동시에 해야 해서 PR 크기가 폭주한다. 본 PR 에서 골격을 미리 마련해두면
 *     실 호출 PR 은 "TODO 영역 채우기 + 실 API 응답 매핑 단위 테스트" 만으로 축소된다.
 *   - 동시에 `mock` 모드는 아무 영향이 없음(factory 가 mock 어댑터를 반환). 회귀 위험 0.
 */
import type { SourcePlatformCode } from '@shared/types/connector-contract.js';
import type { WholesaleAdapter, WholesaleRawProduct, WholesaleSearchQuery } from './types.js';

export interface DomeggookConfig {
  /** 도매매 API 키 (env `DOMEGGOOK_API_KEY` — factory 에서 live 모드일 때 검증). */
  apiKey: string;
  /** API base URL — env override 가능, 기본값 운영 호스트. */
  baseUrl?: string;
}

const DEFAULT_BASE_URL = 'https://domeggook.com/api';

export class DomeggookAdapter implements WholesaleAdapter {
  readonly platform: SourcePlatformCode = 'DOMEGGOOK';
  // cfg 는 향후 실 호출 PR 에서 baseUrl/apiKey 사용 — 현 단계는 보관만(noUnused* 통과 위해 protected 노출).
  protected readonly cfg: Required<DomeggookConfig>;

  constructor(cfg: DomeggookConfig) {
    if (!cfg.apiKey) {
      throw new Error('DomeggookAdapter: apiKey 가 비어있음(factory 검증 누락)');
    }
    this.cfg = { baseUrl: DEFAULT_BASE_URL, ...cfg };
  }

  async search(_query: WholesaleSearchQuery): Promise<WholesaleRawProduct[]> {
    // TODO(live 호출): GET ${baseUrl}/search?q=...&category=... + Authorization: Bearer ${apiKey}
    //   - 페이지네이션(limit/offset), retry/backoff, 429 처리, 응답 schema Zod 검증
    //   - 응답 → mapResponseToRawProduct() 로 공용 타입 변환
    //   - 호출 제한(QPS) 약관 검토 후 적용
    throw new Error(
      'DomeggookAdapter.search NOT_IMPLEMENTED — 실 API 호출은 토큰 발급/약관 검증 완료 후 별도 PR (PRD §18, 금지사항 #5)',
    );
  }

  async getProduct(_sourceProductId: string): Promise<WholesaleRawProduct | null> {
    // TODO(live 호출): GET ${baseUrl}/products/${id} → mapResponseToRawProduct
    throw new Error(
      'DomeggookAdapter.getProduct NOT_IMPLEMENTED — 실 API 호출은 토큰 발급/약관 검증 완료 후 별도 PR',
    );
  }

  /**
   * 도매매 API 응답 → 공용 WholesaleRawProduct 매핑.
   *
   * 실 응답 스키마는 API 문서 확정 후 정의 — 현 단계는 **타입 시그니처 + isMock:false 만** 보장.
   * 실 호출 PR 에서 이 함수를 단위 테스트(fixture JSON → 매핑 결과 단언)와 함께 채운다.
   *
   * @param raw 도매매 API 응답 JSON (any — 스키마 미확정. 실 PR 에서 Zod 검증 추가).
   */
  static mapResponseToRawProduct(_raw: unknown): WholesaleRawProduct {
    // TODO: Zod schema 정의 → safeParse → 매핑.
    // 현 단계 stub: 실 호출이 차단되어 있어 본 함수는 도달 불가. 인터페이스만 명시.
    throw new Error('DomeggookAdapter.mapResponseToRawProduct NOT_IMPLEMENTED — 응답 스키마 확정 후 작성');
    // 참고용 매핑 의도(향후 PR 채울 영역):
    // return {
    //   platform: 'DOMEGGOOK',
    //   sourceProductId: String(raw.id),
    //   sourceSkuCode: String(raw.sku ?? raw.code),
    //   // 원본 상세 URL — 도매매 정식 URL 패턴 (no=상품번호)
    //   sourceProductUrl: `https://domeggook.com/main/product/product.php?no=${raw.id}`,
    //   sourceUrl: `https://domeggook.com/main/product/product.php?no=${raw.id}`,
    //   title: String(raw.name),
    //   categoryPath: raw.categoryPath ?? [],
    //   supplyPrice: Number(raw.supplyPrice),
    //   shippingFee: Number(raw.shippingFee ?? 0),
    //   mainImageUrl: String(raw.mainImage),
    //   detailImageUrls: raw.detailImages ?? [],
    //   // imageUrls: main + detail 합본 — 후보 상세 갤러리용 (사용자 요구사항)
    //   imageUrls: [String(raw.mainImage), ...(raw.detailImages ?? [])],
    //   // imageRightsStatus 매핑 (18 lock #4 — 권리 불명확 SKU 광고 금지):
    //   //   - 도매매 상품 상세 페이지의 "이미지 사용권" 표기 필드 확인.
    //   //     "사용가능" / "permitted" → 'CLEAR'
    //   //     "사용금지" / "denied" / "unclear" → 'UNCLEAR'
    //   //     필드 부재 / null / "" → 'UNKNOWN' (fail-safe: 광고 차단)
    //   //   실 API 응답 필드명 확정 후 갱신 (raw.imageRights / raw.copyrightStatus 등)
    //   imageRightsStatus:
    //     raw.imageRights === 'permitted' ? 'CLEAR' :
    //     raw.imageRights === 'denied' || raw.imageRights === 'unclear' ? 'UNCLEAR' :
    //     'UNKNOWN',
    //   // descriptionRightsStatus 매핑 (R10 Phase 1, 임채원) — 18 lock #4 운영 강화:
    //   //   - 도매매 상품 상세 페이지의 "상세설명 사용권/카피라이트" 별도 표기 확인 (이미지 사용권과 분리).
    //   //     도매처가 상세설명(HTML/텍스트) 카피라이트를 보유하는지 여부 — 제조사 원본 텍스트의 단순 전재면 UNCLEAR.
    //   //     "사용가능" / "permitted" / "owned" → 'CLEAR'
    //   //     "사용금지" / "denied" / "third-party" → 'UNCLEAR'
    //   //     필드 부재 / null / "" → 'UNKNOWN' (fail-safe 광고 차단)
    //   //   TODO: 실 API 응답 필드명 확정 (raw.descriptionRights / raw.copyrightOwnership 등 추정)
    //   descriptionRightsStatus:
    //     raw.descriptionRights === 'permitted' ? 'CLEAR' :
    //     raw.descriptionRights === 'denied' || raw.descriptionRights === 'third-party' ? 'UNCLEAR' :
    //     'UNKNOWN',
    //   // R29 Phase 2.5 (송민호, 2026-05-24) — description 매핑 (markdown 형식).
    //   //   - 도매매 상품 상세 페이지의 본문 HTML 또는 텍스트 영역 → markdown 변환.
    //   //   - HTML → markdown 변환 라이브러리 (예: turndown) 사용 권장 — 실 PR 에서 결정.
    //   //   - petshop ExportPackageItem.product.descriptionMarkdown? 와 1:1 정합 — Connector dry-run 자동 전송.
    //   //   - 미수신 / 빈 본문 시 undefined — FE 가 description section 미렌더.
    //   //   TODO: 도매매 API 응답의 description 필드명 확정 (raw.description / raw.detail / raw.contentHtml 등 추정).
    //   //   FE 측 react-markdown + rehype-sanitize 가 XSS 보호 후 안전 렌더.
    //   description: raw.description ? convertHtmlToMarkdown(String(raw.description)) : undefined,
    //   options: (raw.options ?? []).map((o) => ({ ... })),
    //   material: raw.material,
    //   manufacturer: raw.manufacturer,
    //   countryOfOrigin: raw.origin,
    //   kcNumber: raw.kcNumber ?? null,
    //   isMock: false, // 실 데이터 표식 (mock 과 명확히 구분)
    // };
  }
}
