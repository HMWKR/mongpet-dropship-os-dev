# 워터마크 감지 + 라이선스 증빙 archive — R18-4 P2-6/P2-7 (이준혁, 2026-05-24)

> **목적**: 도매처 이미지의 워터마크/저작권 텍스트 자동 감지 + 권리 클리어 결정 시 증빙 자료 archive.
> **벤치마크**: Image Copyright Checker (워터마크 감지 SaaS) / PicDefense (DMCA Defense Kit).
> **18 lock #4** (권리 불명확 SKU 광고 금지) 자동 가드 — 감지 시 imageRightsStatus 'UNCLEAR' 강제.

---

## 1. 워터마크 감지 (P2-6)

### 1.1 데이터 모델 — `WatermarkDetectionResult`

| 컬럼 | 타입 | 의미 |
|---|---|---|
| `id` | UUID | PK |
| `candidate_id` | UUID FK | 후보 1:N (Cascade) |
| `image_url` | VARCHAR(1000) | 검사한 이미지 URL |
| `has_watermark` | BOOLEAN | 검출 여부 |
| `confidence` | DOUBLE | [0.0, 1.0] 신뢰도 |
| `detected_regions` | JSONB | `[{x,y,width,height,type,text?}]` 영역 배열 |
| `model` | VARCHAR(100) | 'mock' / 'opencv-hough' / 'tesseract-ocr' / 'aws-rekognition' / 'hive-moderation' |
| `created_at` | TIMESTAMPTZ | 생성 시각 |

**유니크 제약**: `(candidate_id, image_url)` — 동일 이미지 재검사 시 단일 row 갱신 (멱등 upsert).

**인덱스**:
- `(candidate_id, has_watermark)` — 후보별 워터마크 카운트.
- `(has_watermark, created_at DESC)` — 운영자 큐 우선순위.

### 1.2 어댑터 SSoT (`server/src/lib/cv/watermark-types.ts`)

```typescript
export interface WatermarkDetector {
  readonly model: WatermarkModel;
  detect(imageUrl: string): Promise<WatermarkDetectionResult>;
  detectBatch(imageUrls: string[]): Promise<WatermarkDetectionResult[]>;
}
```

**현재 구현**: `MockWatermarkDetector` (URL hash 기반 30% 감지 결정적 시뮬레이션).

**향후 활성화** (별 PR 의제):
- `OpenCvHoughWatermarkDetector` — Hough Transform 텍스트/로고 윤곽.
- `TesseractOcrWatermarkDetector` — OCR 텍스트 검출 ('© 도매매').
- `AwsRekognitionWatermarkDetector` — DetectModerationLabels / DetectText.
- `HiveModerationWatermarkDetector` — 시각 분류 모델.

### 1.3 라우트

| Method | Path | Role | 의미 |
|---|---|---|---|
| POST | `/admin/watermark-detect` | OPERATOR+ | 단일 이미지 감지 (URL + 옵션 candidateId) |
| GET | `/admin/watermark-detect?candidateId=` | OPERATOR+ | 후보의 모든 감지 결과 + 요약 |

`POST` 의 candidateId 명시 시:
1. SEC-01 workspace 검증.
2. WatermarkDetectionResult upsert (멱등성).
3. `hasWatermark=true` 시 candidate.product.imageRightsStatus 자동 'UNCLEAR' 강제.
4. 응답에 `rightsAction: 'REVIEW' | 'OK'` 포함 — 운영자 UX 가이드.

### 1.4 자동 검사 (ENV `WATERMARK_DETECTION_ENABLED=true`)

`server/src/lib/cv/watermark-auto-detect.ts` — sourcing run 후보 생성 직후 BG job:
- `setImmediate` 큐잉으로 응답 flush 후 실행 (auto-index.ts 정합 패턴).
- `detectBatch` 호출 → upsert N건 + imageRightsStatus 강등 1회.
- 실패는 fail-safe 흡수 (warn 로그 + 0 반환).

**ENV 분기**:
- `WATERMARK_DETECTION_ENABLED=true` — 자동 검사 활성 (기본 false).
- `WATERMARK_DETECTOR_MODE=mock` — mock 강제 (테스트 안정성).
- `WATERMARK_DETECTOR_MODE=live` — 실 어댑터 (본 PR 미구현 → throw fail-fast).

---

## 2. 라이선스 증빙 archive (P2-7)

### 2.1 데이터 모델 — `RightsEvidence`

| 컬럼 | 타입 | 의미 |
|---|---|---|
| `id` | UUID | PK |
| `candidate_id` | UUID FK | 후보 1:N (Cascade) |
| `type` | enum | LICENSE_AGREEMENT / SUPPLIER_PERMISSION / OWN_PHOTO / OTHER |
| `file_url` | VARCHAR(1000) | 첨부 URL (S3 또는 외부) |
| `uploaded_by` | UUID FK | User (Restrict — 증빙 보존) |
| `notes` | TEXT | 운영자 메모 (최대 2000자) |
| `created_at` | TIMESTAMPTZ | 생성 시각 |
| `deleted_at` | TIMESTAMPTZ? | 소프트 삭제 |

**인덱스**:
- `(candidate_id, created_at DESC)` — 후보 상세 목록 효율.
- `(type)` — 타입별 통계.
- `(uploaded_by)` — 사용자별 영속 조회.

### 2.2 라우트

| Method | Path | Role | 의미 |
|---|---|---|---|
| POST | `/admin/rights-evidence` | APPROVER (OWNER/ADMIN) | 증빙 첨부 (url JSON 모드, multipart 415) |
| GET | `/admin/rights-evidence?candidateId=` | OPERATOR+ | 후보별 증빙 목록 (페이지네이션 + type 필터) |
| DELETE | `/admin/rights-evidence/:id` | OWNER only | 소프트 삭제 (deletedAt 영속) |

**보안 정책**:
- POST: APPROVER — 증빙 첨부는 권리 게이트 통과 결정에 직접 영향.
- DELETE: OWNER — 분쟁 archive 무결성 보호.
- SEC-01: 증빙의 candidate.run.workspaceId 검증.
- 이중 삭제 차단 — 이미 deletedAt 인 row 재삭제 → 409 CONFLICT (멱등).

**multipart**:
- MVP 단계 415 (미지원 안내).
- 별 PR 활성화: S3 PUT presigned URL 생성 → multipart 업로드 후 fileUrl 자동 영속.

### 2.3 R12 권리 검수 큐 통합 (R19+ 의제)

운영자 권리 검수 큐 (`/admin/rights-review`) 에서:
- 증빙 RightsEvidence 1+ 존재 시 "권리 클리어" 버튼 활성화 (UI gate, R19+).
- 증빙 없이 클리어 시도 → FE warning ("증빙 자료 첨부 권장").
- 본 PR 은 BE 영속만 — FE 통합은 김하은 R19+.

---

## 3. 자기합리화 회피 가드

1. **"JSONB 한 컬럼에 다 묶기"** 차단 — `has_watermark` 는 광고 게이트 결정 직접 영향 → 인덱싱 필요한 1급 컬럼.
2. **"운영자 신뢰"** 차단 — 도매처 SVG/이미지 1차 검증 없이 흘러올 위험 + stored XSS / 권리 분쟁.
3. **"AuditLog metadata 에 증빙 URL 묻기"** 차단 — 증빙은 반복 조회/검색/분쟁 forensic 대상인 1급 자원.
4. **"multipart 활성화 부재면 P2"** 차단 — 415 명시 안내 + 향후 S3 활성화 시 인터페이스 무변경.
5. **"감지 시 confidence 낮으면 UNCLEAR 보류"** 차단 — 18 lock #4 가 명확. 일단 감지 = 운영자 명시 검토 필요.
6. **"VIEWER 도 증빙 첨부 가능"** 차단 — 증빙 = 광고 게이트 변경 행위. APPROVER 등급.
7. **"hard delete 가 깔끔"** 차단 — DMCA forensic 시 행위 추적 불가. 소프트 삭제 + AuditLog 의제 정공법.

---

## 4. 향후 의제 (R19+)

| # | 항목 | 책임자 |
|---|---|---|
| 1 | OpenCV/Tesseract/AWS Rekognition/Hive Moderation 어댑터 활성화 | 이준혁 + 한서윤 |
| 2 | RightsEvidence S3 PUT presigned URL + multipart 활성화 | 송민호 + 이준혁 |
| 3 | R12 권리 검수 큐 ↔ RightsEvidence FE 통합 (증빙 첨부 시 클리어 버튼 활성) | 김하은 |
| 4 | RightsEvidence DELETE 시 AuditLog 영속 (`RIGHTS_EVIDENCE_DELETED`) | 송민호 |
| 5 | WatermarkDetectionResult 운영자 UI overlay (좌표 highlight) | 김하은 |
| 6 | 워터마크 감지 batch 재검사 endpoint — `POST /watermark-detect/recheck-all-candidates` (OWNER) | 이준혁 |
| 7 | RightsEvidence 워크스페이스 통계 — type 별 N건 / OWN_PHOTO 비율 KPI | 이도윤 |
