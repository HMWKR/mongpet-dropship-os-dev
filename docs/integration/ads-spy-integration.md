# Ads Spy 다채널 통합 설계 SSoT

> **작성자**: 김태훈 (CTO/AI-ML Lead)
> **R13-2 (2026-05-24)** — gap-analysis-r12 §3 NEW-3 (P1, 매출 가설 CAC -15%).
> **범위**: 데이터 모델 + Adapter 인터페이스 + Mock 구현 + AI Success Score + 라우트.
> **FE 큐/영감 매핑 UI 는 김하은 R14 후속 PR** (본 PR 은 BE/스키마/스코어만).

---

## 0. 한 줄 요약

Dropispy / Minea / Ecomhunt 벤치마크 — FB/IG/Threads/TikTok/Pinterest 광고 카드 spy →
MongPet Creative Studio 의 콘텐츠 영감 입력 + Performance Loop CAC 절감 가설.
본 PR 은 데이터 모델 2 (ExternalAdSnapshot/AdInspiration) + Adapter 4 (types/mock/dropispy/minea) +
Score 함수 (AI Success Score 100점) + 라우트 3 (GET/POST sync/POST inspire) 골격.

---

## 1. 데이터 흐름

```
[외부 광고 API]
  Dropispy (FB/TT 5천만+) / Minea (921M 다채널) / Ecomhunt (targeting)
                  │
                  ▼  AdsSpyAdapter.fetchAds(query)
[server/src/lib/ads-spy/]
  types.ts (인터페이스 SSoT)
  mock.ts (펫 의류 20 ads 시뮬레이션)
  dropispy.ts (호출 골격 — 실 API 비활성)
  minea.ts (호출 골격 — 실 API 비활성)
  score.ts (AI Success Score 100점)
                  │
                  ▼  POST /api/admin/ads-spy/sync (APPROVER)
[Prisma — ExternalAdSnapshot]
  upsert by (source, externalAdId) — 멱등성
  aiScore = calculateAiScore(ad) 자동
                  │
                  ▼  POST /api/admin/ads-spy/:id/inspire (OPERATOR)
[AdInspiration]
  targetType = creative_brief / candidate / creative_asset
  targetId   = 영감을 받은 자원 ID (다형 참조)
                  │
                  ▼
[Creative Brief 생성 시 영감 출처 추적]
  brief.spec.inspirations = [adSnapshotId, ...]
  → 콘텐츠 생성 프롬프트에 광고 카피/이미지 참고 가능
                  │
                  ▼
[Performance Loop]
  inspire 매핑 광고 vs 일반 콘텐츠 CAC 비교
  → CAC -15% 가설 검증
```

---

## 2. 펫 의류 광고 spy 시나리오

### 시나리오 A: 가을·겨울 패딩 시즌 진입 8주 전

```
1. 운영자가 GET /ads-spy?category=APPAREL&newOnly=true 큐 조회
2. velocityScore DESC 정렬로 "새로 나오고 인기 상승 중인 펫 패딩 광고" 우선 노출
3. velocityScore >= 0.7 + activeDays >= 14 광고만 영감 채택
4. POST /:id/inspire { targetType: 'creative_brief', targetId: <겨울 컬렉션 brief> }
5. Creative Studio 가 광고 카피/이미지 영감 인용하여 MongPet 자체 콘텐츠 생성
6. AI Disclosure 표시 + Product Truth 검사 + SKU Ad Eligibility Gate 통과
7. Performance Loop 측정 → CAC 비교
```

### 시나리오 B: 하네스 봄·여름 트렌드 광고 spy

```
1. GET /ads-spy?category=HARNESS&source=INSTAGRAM
2. AI Score >= 70 광고만 표시 (필터 R14 FE 추가)
3. 영감 매핑 → 봄 산책 시즌 카드뉴스 브리프
```

---

## 3. 운영자 워크플로우 (R14 FE 구현 예정)

```
[Ads Spy 큐 페이지]
  ┌─────────────────────────────────────────────────────┐
  │ 필터: 채널 ▼  카테고리 ▼  newOnly ☑  AI Score ≥ 70 │
  └─────────────────────────────────────────────────────┘
  ┌─────────────────────────────────────────────────────┐
  │ [광고 카드]                          AI Score: 87  │
  │ 📱 INSTAGRAM | 멍펫스튜디오                         │
  │ "신상 펫 패딩 — 지금 구매"                          │
  │ 🔥 velocity 0.85 | engagement 8% | active 30일      │
  │ [영감으로 등록] [무시] [원본 보기]                  │
  └─────────────────────────────────────────────────────┘
                       │
                       ▼ [영감으로 등록]
  ┌─────────────────────────────────────────────────────┐
  │ 영감 대상 선택:                                      │
  │ ○ 후보 (Sourcing Candidate)                          │
  │ ○ 콘텐츠 자산 (Creative Asset)                       │
  │ ● 브리프 (Creative Brief)                            │
  │ 메모: "겨울 패딩 광고 카피 영감 — 짧고 강한 CTA"     │
  └─────────────────────────────────────────────────────┘
```

---

## 4. 비용 추정 (실 API 활성화 시)

| 어댑터 | 플랜 | 비용 | 광고 풀 | 권장 도입 시점 |
|---|---|---:|---|---|
| **Dropispy** | Starter | $30/월 | FB/TT 5천만+ | MVP 후 1차 — 가장 저렴 + 펫 카테고리 충분 |
| **Minea** | Starter | $49/월 | 921M 다채널 | MVP 후 2차 — 25 메트릭 정밀 분석 필요 시 |
| **Ecomhunt** | Pro | $29/월 | targeting 제안 | 광고 운영 단계 (브리프 단계는 후순위) |

**MVP 정책**: 본 PR 은 `ADS_SPY_ADAPTER_MODE=mock` (default). 실 도입 시점에 Dropispy 1개 먼저 활성화 권장.

---

## 5. AI Success Score 정합

### 가중치 SSoT (`server/src/lib/ads-spy/score.ts`)

| 시그널 | 가중치 | 정규화 |
|---|:--:|---|
| velocityScore | 30 | [0, 1] 선형 |
| engagementRate | 25 | [0, 0.12] → [0, 1] |
| activeDays | 20 | <7 → 0, 7~90 선형, ≥90 만점 |
| categoryFit | 15 | 펫 매칭 → 만점 / 미매칭 → 5 (fallback) |
| isNewEntry | 10 | true → 만점 / false → 0 |
| **합계** | **100** | — |

**불변식**: 5 가중치 합 = 100 (단위 테스트 강제).

### 사용 패턴

```typescript
import { calculateAiScore } from '../lib/ads-spy/score.js';

// sync 라우트가 매 광고 upsert 시 자동 호출
const aiScore = calculateAiScore(ad); // 0~100 정수
await prisma.externalAdSnapshot.upsert({
  ...
  create: { ..., aiScore },
  update: { ..., aiScore },
});
```

---

## 6. Mock → Live 전환 체크리스트

### Dropispy 활성화 (P1 후순위)

- [ ] Dropispy Starter 구독 + DROPISPY_API_KEY 발급
- [ ] 약관 검토 — 광고 메타 사용 권한 확인
- [ ] 환경변수 안전 보관 (Vercel/Doppler/Vault)
- [ ] `dropispy.ts` TODO 블록의 호출 코드 활성화
- [ ] 응답 캐싱 (Redis TTL 6h — 광고는 변동 빈도 낮음)
- [ ] 호출 제한 모니터링 (Dropispy 플랜별 limit)
- [ ] 통합 테스트 — 실 응답 fixture 기반
- [ ] env `ADS_SPY_ADAPTER_MODE=live` factory 분기 추가
- [ ] 운영 sync cron — `0 */6 * * *` 6시간마다 sync (BullMQ 워커)

### Minea 활성화 (선택 — 2차)

- [ ] Minea Starter 구독 + MINEA_API_KEY
- [ ] 25 메트릭 → MongPet 5 메트릭 매핑 검증
- [ ] AI Success Score (Minea 자체) 보존 → metrics.mineaAiScore
- [ ] 호출 제한 모니터링

### Ecomhunt (광고 운영 단계 — 후순위)

- [ ] targeting 제안 데이터 모델 별도 (본 PR 범위 외)

---

## 7. 자기합리화 회피 명시

> 본 PR 검토 시 다음 패턴은 **명시적 차단**:

- ❌ "NEW-3 는 P2 의제로 미뤄도 OK" — gap-analysis-r12 P1 매출 가설, CAC -15% 최대 효과
- ❌ "Mock 만 만들고 인터페이스 단순화" — Adapter SSoT (mock/dropispy/minea) + Score + 라우트 모두 사전 마련
- ❌ "AI Score 는 NEW-4 라 본 PR 제외" — Minea 벤치마크 NEW-4 의 *핵심 시그널* 이므로 본 PR 통합
- ❌ "인덱스 없어도 OK" — (source, externalAdId) unique + (isActive, firstSeenAt) DESC 사전 부여

---

## 8. 회귀 가드

- Prisma schema 36 → 38 모델 (Creative 15 → 17)
- 단위테스트 15 (mock 10 + score 5) + 라우트 8 = 23 신규
- 기존 391 테스트 회귀 0 (의존 모델 추가만, 기존 모델 무수정)

---

## 9. 다음 라운드 권고

- **R14 (김하은)**: FE `/admin/ads-spy` 큐 페이지 + 영감 매핑 모달 + AI Score 배지
- **R14+ (김태훈)**: Dropispy 실 활성화 PR (API 키 + 캐싱 + cron)
- **R14+ (이수진)**: Performance Loop 가 inspire 매핑 광고와 일반 콘텐츠 CAC 비교 메트릭 추가
