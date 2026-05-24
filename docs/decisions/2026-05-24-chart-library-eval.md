# 차트 라이브러리 검토 — 자체 SVG/Tailwind vs recharts 도입

> **작성**: 정하린 (성능 엔지니어) · **일자**: 2026-05-24 · **라운드**: R24-4
> **상태**: 의제 (정하린 권장 + 근거). 채택 결정권 = 이서현(FE Lead) + 박지훈(QA) + 사용자.
> **참조**: R16-1 김하은 채택 결정 (자체 SVG 노선), R20-3 bundle-opt 측정 (이서현)

---

## 1. 현황 [검증됨, Grep + wc]

자체 SVG/Tailwind 차트 컴포넌트 14종 누적 (R10~R24):

| 컴포넌트 | 줄수 | 차트 종류 | ARIA |
|---|---:|---|:---:|
| `analytics/kpi-card.tsx` | 257 | KPI 카드 + 트렌드 indicator | 6 |
| `analytics/hypothesis-card.tsx` | 266 | 가설 검증 카드 | 3 |
| `analytics/decision-donut.tsx` | 167 | 도넛 (Decision 비율) | 2 |
| `analytics/category-comparison.tsx` | 145 | 카테고리 비교 막대 | 5 |
| `analytics/funnel-chart.tsx` | 126 | 4단계 깔때기 | 5 |
| `analytics/time-series-placeholder.tsx` | 88 | placeholder | 1 |
| `candidates/competition-price-chart.tsx` | 464 | 5 bin 히스토그램 + 통계 카드 | - |
| `candidates/keyword-volume-chart.tsx` | 408 | 키워드 볼륨 그래프 | - |
| `candidates/ranking-history-chart.tsx` | 325 | 순위 히스토리 | - |
| `candidates/seasonality-indicator.tsx` | 284 | 계절성 지표 | - |
| `candidates/saturation-gauge.tsx` | 281 | 포화도 게이지 | - |
| `candidates/ai-success-gauge.tsx` | 118 | AI 점수 게이지 | - |
| `candidates/watermark-overlay.tsx` | 103 | 워터마크 오버레이 | - |
| `ads-spy/ad-score-gauge.tsx` | 111 | Ad Score 게이지 | meter |
| **합계** | **3,143** | | **22+ aria** |

- (예정 R24-1) `engagement-history-chart.tsx` — 추가 ~120-200줄 추정 → 누적 3,300줄+
- analytics 디렉토리 (763줄, 22 ARIA) 가 *가장 정교*. candidates/* 5종 (1,808줄)이 *가장 무거움*.
- 패턴: Tailwind 표준 클래스 배열(예: `WIDTH_CLASSES` 13단계, `BAR_HEIGHT_CLASSES` 7단계)로 arbitrary value JIT 함정 회피 — R20-3 측정에서 bundle 영향 0 확인.
- inline `style={{ width: '${pct}%' }}` 사용 = 1 파일 (`ad-score-gauge.tsx:81,103`) — 동적 % 정밀 표현은 표준 클래스 한계.
- Build [검증됨]: First Load JS shared 87.3 kB / 차트 적재 라우트 `/candidates/[id]` 136 kB / `/analytics` 108 kB / `/ads-spy` 118 kB.

---

## 2. 옵션 A — 자체 SVG 유지 (현 노선, R16-1 채택)

### 장점
- **번들 증가 0** — 차트 라이브러리 의존성 없음. shared chunk 87.3 kB 유지.
- **Tailwind JIT 정합 [검증됨]**: WIDTH_CLASSES/BAR_HEIGHT_CLASSES 패턴이 arbitrary value 회피 → JIT 미생성 함정 0건.
- **SSR/RSC 친화**: 'use client' 일부 보장이나 차트 자체는 정적 DOM → hydration cost 미세.
- **접근성 우수 [검증됨]**: analytics 6개 컴포넌트에 `role="img"` / `role="meter"` / `aria-valuenow` / `aria-valuetext` 한국어 22건 적재 — recharts는 default ARIA 빈약(별도 wrapper 필요).
- **라이선스 위험 0**: recharts (MIT) 위험 자체는 낮으나 transitive deps(d3-* 등) 추가 ~20 패키지.

### 단점
- **누적 3,143줄 유지보수**: 차트 종류 추가 시 50~450줄 신규 — 시각 일관성 검증 부담 + 디자이너 핸드오프 비용.
- **`style={{ width }}` inline 잠재 함정**: 동적 % 정밀 표현 필요 시 표준 클래스 한계 → inline style 환원. 1 파일 사용 중.
- **고급 인터랙션 한계**: hover tooltip / brush selection / zoom 등 본격 인터랙티브 차트 자체 구현 부담 매우 큼 (수백 줄+a11y 재설계).
- **R16-1 결정의 R24 시점 ROI 재평가 필요**: 14개 → ?개 추가 예상 시 단순 누적 코드 곡선 가속.

---

## 3. 옵션 B — recharts 전면 도입

### 장점
- **차트 코드 ~70% 절감 추정**: 평균 224줄/차트 → recharts 사용 시 60~90줄/차트 [추정, recharts docs LineChart/BarChart 예제 기준].
- **고급 인터랙션 무료**: Tooltip / Legend / Brush / ResponsiveContainer 표준 제공.
- **디자이너 핸드오프 향상**: Figma → recharts props 매핑 표준 패턴 확립 (커뮤니티 가이드 풍부).

### 단점
- **번들 증가 ~140 kB (raw, gzip ~45 kB) [추정]**: recharts + d3-shape + d3-scale + d3-array 등 transitive deps. R20-3 측정에서 shared 87.3 kB 안정 → +45 kB gzip 추가 시 132 kB 도달 = **50% 증가**. 모바일 Slow 4G LCP +500~800ms [추정].
- **ARIA 재구축 부담**: recharts default ARIA 미흡 (`role="img"` 자체는 있음, 단 `aria-valuetext` 한국어 / `role="meter"` 게이지 패턴 별도 wrapper). 본 콘솔의 22 ARIA 적재 수준 도달 = 추가 wrapper 250~400줄 [추정].
- **SSR 충돌 위험**: recharts는 'use client' 강제 (window/document 의존). 현재 일부 정적 라우트(/analytics 등) 가 prerender 가능한 이점 손실 가능.
- **R20-3 측정 도구 사전 보유 [검증됨]**: `@next/bundle-analyzer` 도입 완료 → 도입 전 정확 측정 가능.
- **dev/prod 빌드 시간 증가**: d3-* transitive 컴파일 비용 [추정 +5~10%].

---

## 4. 옵션 C — 일부 도입 (analytics 만 + candidates/ads-spy 자체 SVG 유지)

### 장점
- **analytics 가 가장 복잡 + 자주 변경됨**: KPI 대시보드(`/analytics` 108 kB)는 BE `/api/analytics/*` 시계열 + 카테고리 비교 + 깔때기 등 *시계열 인터랙션* 수요 최대. recharts 이점 최대치.
- **번들 영향 최소화**: recharts 적재를 `/analytics` route-specific chunk 로 격리 → shared 87.3 kB 보존, 영향 라우트만 +40~50 kB.
- **candidates/ads-spy 차트는 *지표형 게이지/막대*** — recharts 강점(시계열 인터랙션) 부재. 자체 SVG 유지 ROI 양호.
- **점진 도입 + 측정**: bundle-analyzer 로 라우트별 영향 직접 검증 가능 → 회귀 차단 게이트.

### 단점
- **두 패턴 공존**: 신규 차트 작성 시 "analytics 면 recharts, 그 외 자체 SVG" 결정 가이드 별도 필요 → 결정 비용.
- **analytics route 만 +40~50 kB gzip 증가 [추정]**: 모바일 Slow 4G LCP +200~400ms 추정 (현 R18-1 /login 652ms 대비 30~60% 증가).
- **ARIA wrapper 부분 작성 부담** (analytics 한정 6개 컴포넌트만 → 분량 적음).

---

## 5. 옵션별 트레이드오프 표

| 항목 | A (자체 유지) | B (recharts 전면) | C (analytics 한정) |
|---|:---:|:---:|:---:|
| 번들 증가 (gzip) | **+0 kB** | +45 kB shared 또는 분산 | +40~50 kB analytics 만 |
| 모바일 Slow 4G LCP 영향 | 0 | +500~800ms [추정] | +200~400ms [추정, /analytics 만] |
| 차트 코드 유지보수 | 3,143줄 → +200줄/추가 | 3,143줄 → ~900줄 마이그 + 신규 60~90줄/추가 | 763줄 → ~250줄 마이그 + 신규 분기 |
| 접근성 (ARIA 22건) | 보존 | wrapper 재구축 250~400줄 | analytics 만 재구축 ~120줄 |
| SSR/RSC 친화 | 우수 | 'use client' 강제 | analytics 만 'use client' |
| 디자이너 핸드오프 | 수동 | 표준 props | 부분 표준 |
| 인터랙션 (hover/brush/zoom) | 자체 구현 비용 | 무료 | analytics 만 무료 |
| 라이브러리 라이선스 위험 | 0 | recharts MIT + d3-* | 동 |
| R18-1 LCP-WAIT 우선순위와 충돌 | **충돌 0** | **충돌** (별 PR 영향도 잠식) | **약한 충돌** |
| 즉시 적용 가능 | 이미 적용 | 별 PR 대 | 별 PR 중 |
| dev/prod 빌드 시간 | 0 | +5~10% [추정] | +2~3% [추정] |

---

## 6. 정하린 권장

**옵션 A — 자체 SVG 유지 (조건부 옵션 C 재검토 R25+)**

### 근거
1. **R18-1 우선순위 충돌 회피 [검증됨]**: 정하린 R18-1 잔여 결함 영향도 1위 = PERF-MOB-LCP-WAIT (이서현 P0, 별 PR 대). recharts 도입은 *bundle +45 kB* 추가 → 정하린 R18-1 의 LCP 1500ms 단축 목표와 정면 충돌. 본 라운드 R24-4 시점 도입 시 LCP-WAIT 효과 잠식 가능 [추정].
2. **R20-3 측정 데이터 [검증됨]**: `optimizePackageImports + browserslist` 적용해도 shared 87.3 kB 동일. shared chunk 의 +45 kB 추가는 R20-3 측정 1 kB 절감 대비 **45배 역행**. 본 라운드 ROI 매우 부정적.
3. **현 ARIA 22건 자산 [검증됨]**: analytics 6 컴포넌트의 `role="meter"` / `aria-valuetext` 한국어 22건은 *recharts 도입 시 재구축 필요한 자산*. 옵션 B/C 모두 wrapper 추가 부담.
4. **누적 3,143줄은 *문제이긴 하나 임계 미달***: 14 차트 컴포넌트가 평균 224줄. R25+ 에 +5~10 차트 추가 예상 → 약 4,500~5,500줄 도달 시점에 옵션 C 재검토. 본 라운드는 *유지보수 비용 vs LCP 영향* 비교에서 LCP가 우세.
5. **inline `style={{ width }}` 1 파일은 *허용 가능 함정***: ad-score-gauge.tsx 1개 inline style 은 정밀 % 표현 필요 결과. 패턴 표준화 (예: `WIDTH_PERCENT_STYLE = { width: '${pct}%' }` constant) 로 정합 가능.

### 옵션 C 재검토 트리거 (R25+)
- 차트 컴포넌트 누적 **25개 이상** 도달 (현 14개 + 약 11개 추가)
- 또는 `/analytics` 가 **5종 이상의 시계열 인터랙티브 차트** 필요 (brush/zoom/tooltip 표준화 압박)
- 또는 R18-1 PERF-MOB-LCP-WAIT (옵션 C, middleware SSR) **확정 안착** 후 LCP 임계 안정화 확인

### 즉시 가능 의제 (코드 변경 없이)
- **(이서현 P3)** 자체 SVG 차트 SSoT 패턴 문서화 — `WIDTH_CLASSES / BAR_HEIGHT_CLASSES` 표준 클래스 배열 패턴 + `role="meter"` ARIA 패턴 정합 가이드 (`docs/patterns/chart-components.md` 신규).
- **(정하린 P3)** PR 당 차트 컴포넌트 줄수 회귀 차단 — `@next/bundle-analyzer` 결과 + 차트 디렉토리 wc -l 합계 PreCommit hook 의제. 4,000줄 임계 도달 시 자동 경고.
- **(박지훈 P3)** 차트 a11y 회귀 e2e — axe-core 로 22 ARIA 위반 0 회귀 차단.

---

## 7. 의사결정 요청

```
1. 옵션 A (자체 유지) 채택 → 본 의제 종결
2. 옵션 C (analytics 한정 recharts) 검토 강행 → 이서현 별 PR 사전 측정 의제 추가
3. R25+ 재검토 트리거 합의 (25 컴포넌트 도달 또는 LCP-WAIT 안착 후)
```

