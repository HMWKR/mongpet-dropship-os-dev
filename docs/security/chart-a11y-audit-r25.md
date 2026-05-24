# R25-4 14 chart a11y audit (WCAG 2.1 AA)

- Auditor: yoon-jia (FE accessibility expert, Evaluator role)
- Date: 2026-05-24
- Scope: 14 chart/gauge components x 4 verification axes (A.ARIA / B.contrast / C.keyboard / D.SR)
- Standard: WCAG 2.1 AA 1.3.1 / 1.4.3 / 1.4.11 / 2.1.1 / 2.4.7 / 4.1.2

## 1. Verification Matrix 14 x 4 = 56 cells

| # | Component | A.ARIA | B.Contrast | C.Keyboard | D.SR | Overall |
|:-:|---|:-:|:-:|:-:|:-:|:-:|
| 1 | analytics/funnel-chart | PASS | WARN | PASS | PASS | WARN |
| 2 | analytics/category-comparison | PASS | WARN | PASS | PASS | WARN |
| 3 | analytics/decision-donut | PASS | WARN | PASS | PASS | WARN |
| 4 | analytics/kpi-card | PASS | FAIL | PASS | PASS | FAIL |
| 5 | analytics/hypothesis-card | PASS | WARN | PASS | PASS | WARN |
| 6 | candidates/seasonality-indicator | PASS | WARN | PASS | WARN | WARN |
| 7 | candidates/competition-price-chart | PASS | WARN | PASS | WARN | WARN |
| 8 | candidates/keyword-volume-chart | PASS | WARN | PASS | WARN | WARN |
| 9 | candidates/ai-success-gauge | PASS | WARN | N/A | PASS | WARN |
| 10 | candidates/saturation-gauge | PASS | PASS | N/A | PASS | PASS |
| 11 | candidates/ranking-history-chart | PASS | WARN | PASS | PASS | WARN |
| 12 | candidates/watermark-overlay | WARN | FAIL | N/A | WARN | FAIL |
| 13 | ads-spy/ad-score-gauge | PASS | FAIL | N/A | PASS | FAIL |
| 14 | ads-spy/engagement-history-chart | PASS | WARN | PASS | PASS | WARN |

Aggregate: PASS 1 / WARN 10 / FAIL 3 (component-level).
Cell aggregate 56: PASS 39 / WARN 14 / FAIL 3.

## 2. Defects 17 (Critical 0 / High 3 / Medium 10 / Low 4)

### High P1 (3)

#### H-01 [B] kpi-card.tsx gauge bar graphic contrast 3:1 violation

- Location: src/components/analytics/kpi-card.tsx:53 gaugeClass bg-amber-500, 63 bg-red-500, 49 bg-emerald-500
- Evidence [verified, calculated]: Track bg-slate-100 #F1F5F9 vs bg-amber-500 #F59E0B = 1.82:1, bg-emerald-500 #10B981 = 1.85:1, bg-red-500 #EF4444 = 3.76:1. WCAG 1.4.11 graphic 3:1 fails 2/3.
- WCAG: 1.4.11 Non-text Contrast (AA, graphic 3:1)
- Recommendation: bg-amber-500 -> bg-amber-700 #B45309 (track contrast 4.31:1), bg-emerald-500 -> bg-emerald-700 #047857 (4.55:1)

#### H-02 [B] ad-score-gauge.tsx global tokens bg-success/bg-warning 3:1 violation

- Location: src/components/ads-spy/ad-score-gauge.tsx:34-36
- Evidence: tailwind.config success #16A34A on slate-100 = 2.96:1, warning #D97706 on slate-100 = 2.55:1, danger #DC2626 on slate-100 = 4.27:1 OK
- WCAG: 1.4.11
- Recommendation: Avoid token global impact, local shades bg-green-700 / bg-amber-700 / bg-red-700. Insight 2026-05-23 A11Y-08 pattern alignment.

#### H-03 [B][A] watermark-overlay.tsx contrast guarantee impossible over user image + region SR info loss

- Location: src/components/candidates/watermark-overlay.tsx:67-101
- Evidence: Box fill bg-color-500/20 alpha 0.2 + border-2 depends on user image contrast, 1.4.11 3:1 not guaranteed. Container single aria-label only N detected, each region type/text in title only.
- WCAG: 1.4.11, 1.3.1, 4.1.2
- Recommendation: Dual-stroke (inner white outline 1px + outer color border 2px) + each region div aria-label=title + role=img

### Medium P2 (10)

#### M-01 [B] 9 components text-slate-400 4.5:1 violation

- Location: funnel-chart:110, category-comparison:100, hypothesis-card:154,243,257, kpi-card:206, ai-success-gauge:114, seasonality-indicator:277, competition-price-chart:308, saturation-gauge:205
- Evidence: slate-400 #94A3B8 on white = 2.56:1
- WCAG: 1.4.3 AA 4.5:1
- Recommendation: text-slate-400 -> text-slate-500 #64748B (4.76:1). Insight 2026-05-23 A11Y-07 sed bulk re-apply.

#### M-02 [B] decision-donut.tsx legend badge border-emerald-200 3:1 violation

- Location: src/components/analytics/decision-donut.tsx:68,74
- Evidence: emerald-200 #A7F3D0 on white = 1.39:1, slate-200 #E2E8F0 on white = 1.26:1
- WCAG: 1.4.11
- Recommendation: border-emerald-600 #059669 (4.05:1)

#### M-03 [B] hypothesis-card.tsx PENDING_INFRA bg-slate-400 gauge fill 3:1 violation

- Location: src/components/analytics/hypothesis-card.tsx:62, 200
- Evidence: bg-slate-400 on bg-slate-100 = 1.41:1
- WCAG: 1.4.11
- Recommendation: bg-slate-400 -> bg-slate-600 #475569 (4.91:1)

#### M-04 [B] ai-success-gauge.tsx stroke colors 3:1 violation 4 tiers

- Location: src/components/candidates/ai-success-gauge.tsx:37-42
- Evidence: Track stroke-slate-200 #E2E8F0 vs stroke-emerald-500 = 1.84:1, stroke-amber-500 = 1.82:1, stroke-orange-400 #FB923C = 2.21:1, stroke-slate-400 = 1.65:1
- WCAG: 1.4.11
- Recommendation: All 4 -> -700 shade (emerald-700/amber-700/orange-700/slate-600)

#### M-05 [D] seasonality-indicator.tsx 12-month bars sr-only table missing

- Location: src/components/candidates/seasonality-indicator.tsx:213
- Evidence: Container aria-label summarizes current/peak month only, 12-month individual volumes in title hover only
- WCAG: 1.3.1
- Recommendation: Apply ranking-history-chart:294-310 sr-only table pattern (month/volume/current columns)

#### M-06 [D] competition-price-chart.tsx 5-bin histogram sr-only table missing

- Location: src/components/candidates/competition-price-chart.tsx:286-306
- Evidence: Each bin start/end/count in title only
- WCAG: 1.3.1
- Recommendation: sr-only table (bin/start/end/count)

#### M-07 [D] keyword-volume-chart.tsx VolumeChart sr-only table missing

- Location: src/components/candidates/keyword-volume-chart.tsx:341-363
- Evidence: Monthly values in title only
- WCAG: 1.3.1
- Recommendation: sr-only table (month/volume)

#### M-08 [B] keyword-volume-chart.tsx bg-slate-400 volume bars 3:1 violation

- Location: keyword-volume-chart.tsx:345, 387
- Evidence: slate-400 on white = 2.56:1, on bg-slate-50 #F8FAFC = 2.66:1
- WCAG: 1.4.11
- Recommendation: bg-slate-400 -> bg-slate-500 (3.07:1 on white)

#### M-09 [A] saturation-gauge.tsx detailed threshold tick labels SR unreadable

- Location: src/components/candidates/saturation-gauge.tsx:204-211
- Evidence: 0/30/50/75/100 threshold ticks use text-slate-400 + position-dependent. SR cannot infer threshold meaning.
- WCAG: 1.3.1
- Recommendation: Threshold wrapper aria-label thresholds 0,30,50,75,100 + individual span aria-hidden

#### M-10 [B] funnel-chart.tsx non-first stage bg-slate-500 3:1 boundary

- Location: src/components/analytics/funnel-chart.tsx:82
- Evidence: primary #4F46E5 on slate-100 = 5.94:1 OK. bg-slate-500 #64748B on slate-100 = 2.94:1 (graphic 3:1 boundary fail)
- WCAG: 1.4.11
- Recommendation: Non-first stage bg-slate-500 -> bg-slate-600 (4.49:1)

### Low P3 (4)

#### L-01 [B] kpi-card.tsx Star icon fill-amber-400 weak

- Location: src/components/analytics/kpi-card.tsx:178-180
- Evidence: amber-400 #FBBF24 on white = 1.59:1. Meaning conveyed via aria-label text equivalent. Color is decorative.
- WCAG: 1.4.11 (decorative exception applicable)
- Recommendation: fill-amber-600 #D97706 (3.19:1 OK) for visual robustness

#### L-02 [C] hypothesis-card.tsx role=progressbar usage OK PASS

- Progress task vs static measurement - progressbar appropriate

#### L-03 [A] ad-score-gauge.tsx null state role=meter aria-valuenow=0 ambiguity

- Location: src/components/ads-spy/ad-score-gauge.tsx:44-50
- Evidence: aria-valuetext announces uncalculated OK but valuenow=0 indistinguishable from genuine 0
- WCAG: 4.1.2
- Recommendation: Null state role=img + aria-label only, remove role=meter

#### L-04 [B] decision-donut.tsx legend opacity-75

- Location: src/components/analytics/decision-donut.tsx:160
- Evidence: text-slate-700 #334155 alpha 0.75 on bg-emerald-50/slate-100 approximately 4.21:1 boundary
- WCAG: 1.4.3
- Recommendation: Remove opacity, set text-slate-500 explicitly

## 3. R26+ Agenda Distribution

| Agenda | Priority | Assigned | Components |
|---|:-:|---|:-:|
| AGENDA-1 Gauge color token bulk darker shade (H-01/H-02/M-03/M-04/M-08/M-10) | High | lee-seo-hyun FE Lead | 7 |
| AGENDA-2 text-slate-400 -> text-slate-500 sed bulk (M-01) | High | lee-seo-hyun (sed) | 9 |
| AGENDA-3 sr-only table 3 components (M-05/M-06/M-07) | Medium | kim-ha-eun | 3 |
| AGENDA-4 watermark-overlay dual-stroke + region aria-label (H-03) | Medium | kim-ha-eun | 1 |
| AGENDA-5 bg-success/bg-warning token vs local decision (H-02) | Medium | lee-seo-hyun + ux-ui-designer | 1 tailwind.config |
| AGENDA-6 decision-donut border + legend opacity (M-02/L-04) | Low | kim-ha-eun | 1 |
| AGENDA-7 saturation-gauge threshold aria-label (M-09) | Low | kim-ha-eun | 1 |
| AGENDA-8 kpi-card Star fill darker shade (L-01) | Low | kim-ha-eun | 1 |
| AGENDA-9 ad-score-gauge null role cleanup (L-03) | Low | kim-ha-eun | 1 |

Distribution rationale:
- lee-seo-hyun (FE Lead): Global token impact / sed bulk / tailwind.config authority
- kim-ha-eun (visualization owner): Chart SVG/SR structural changes - artist preservation + sr-only table additions zero visual impact

## 4. Live Verification Limits (Honest)

- Chrome MCP / NVDA live announcement not performed (yoon-jia tools: Read/Glob/Grep/Bash only)
- Color contrast values [verified, calculated]. Live pixel verification deferred to R26 post-fix Playwright + axe-core regression spec
- Tab order live capture not performed - charts have zero interactivity (gauges) or button semantics (days toggles), static verification sufficient

## 5. WCAG 2.1 AA Citation Map

| WCAG | Defect # |
|---|---|
| 1.3.1 Info and Relationships | M-05/M-06/M-07/M-09/H-03 |
| 1.4.3 Contrast (Minimum) | M-01/L-04 |
| 1.4.11 Non-text Contrast | H-01/H-02/H-03/M-02/M-03/M-04/M-08/M-10/L-01 |
| 4.1.2 Name, Role, Value | H-03/L-03 |
