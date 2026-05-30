/**
 * 의류 사이즈 라벨 정규화 (P1 LIVE-2 keystone, 2026-05-29 송민호).
 *
 * 배경:
 *   도매꾹/오너클랜 응답 옵션의 size 라벨은 비표준 자유 텍스트다 — "소형"/"중형"/"M(중형)"/
 *   "1호"/"FREE"/"가슴38"/"40cm" 등 형태가 제각각. 기존 auto-map 은 SupplierSizeMapping 시드의
 *   sizeLabel 과 정확매칭(lowercase) 만 했기 때문에, 시드에 없는 자유 라벨은 전부 매칭 실패 →
 *   chest 미영속 → petshop export SIZE_AXIS_INSUFFICIENT BLOCKER 발생.
 *
 * 정정:
 *   본 모듈이 자유 라벨을 4우선순위로 정규화한다.
 *     ① 측정값 추출 (가슴/목/등 + 숫자, 또는 라벨 없는 단일 cm) → measures 직접 산출 (source MEASURE).
 *     ② 캐노니컬 synonyms 매칭 (소형/M/large 등 → S/M/L/XL/2XL) (source CANONICAL).
 *     ③ 호수 매핑 (1호~5호 → S~2XL, 저신뢰 0.4) (source HOSU).
 *     ④ 실패 (source NONE).
 *
 * 캐노니컬 버킷 = OS 등록 시드 5버킷(S/M/L/XL/2XL) 1:1 정합 (설계 lock, 신규 값 도입 X).
 *   ⚠️ 내부 breed-fit 레이어의 S/M/Mong/L/XL 5-band(StandardLabel) 와는 *별개 체계*다 — 혼동 주의.
 *   사용자 화면 직접 표기는 L61 lock(상대 표현 5단계) 책임이며 본 모듈 출력은 내부 캐노니컬 코드.
 *
 * petshop 정합: measures(chest/neck/back) 는 petfit pipeline REQUIRED_SIZE_AXES 정합.
 *   호수→cm 직접 변환은 브랜드별 비표준이라 절대 금지(버킷 추정만, conf 0.4).
 */

/** 정규화 캐노니컬 버킷 — OS 등록 시드 5버킷 1:1. (FREE 는 별도 sentinel 로 M 흡수.) */
export type SizeCanonical = 'S' | 'M' | 'L' | 'XL' | '2XL';

/** 정규화 결과 소스 분류 — confidence 정책과 1:1. */
export type SizeNormalizeSource = 'MEASURE' | 'CANONICAL' | 'HOSU' | 'NONE';

/** 추출된 측정값(cm). 축별 옵셔널 — 일부 축만 추출될 수 있다. */
export interface SizeMeasures {
  chest?: number;
  neck?: number;
  back?: number;
}

/** normalizeSizeLabel 반환 형태. */
export interface SizeNormalizeResult {
  /** 캐노니컬 버킷 (CANONICAL/HOSU 성공 시). MEASURE 만 산출되면 미설정. */
  canonical?: SizeCanonical;
  /** 측정값 (MEASURE 성공 시). chest/neck/back 중 추출된 축만. */
  measures?: SizeMeasures;
  /** 신뢰도 0~0.9. confidencePolicy 정합. */
  confidence: number;
  /** 산출 경로. */
  source: SizeNormalizeSource;
}

/**
 * confidence 정책 상수 (설계 입력 confidencePolicy 그대로).
 *   - MEASURE 라벨+숫자 명시 추출 + 범위 가드 통과 = 0.9.
 *   - bare cm (축 라벨 없는 단일 cm → chest 추정) = 0.7 강등.
 *   - CANONICAL synonyms 매칭 = 0.6.
 *   - HOSU(호수) = 0.4 저신뢰 (브랜드별 호수 체계 비표준).
 *   - fail = 0.
 */
const CONFIDENCE = {
  measureExtract: 0.9,
  bareCmDemoted: 0.7,
  canonical: 0.6,
  free: 0.5, // FREE/단일/onesize → M 추정 (실측 불명확이라 canonical 0.6 과 hosu 0.4 사이 0.5).
  hosu: 0.4,
  fail: 0,
} as const;

/** 정규화 입력 길이 상한 — 정상 사이즈 라벨은 수십자 이내. 초과 시 NONE (ReDoS 1차 방어). */
const MAX_LABEL_LENGTH = 64;

/**
 * 캐노니컬 synonyms 테이블 (설계 입력 buckets[].synonyms 그대로 상수화).
 *   - 모든 synonym 은 NFKC + trim + 단일공백 + 소문자화 된 비교 문자열 기준으로 매칭한다.
 *   - 동일 토큰이 두 버킷에 중복되지 않도록 설계 입력 그대로 1:1 유지.
 *   - FREE/단일/onesize 류는 별도 edge-case 정규식(FREE_SIZE_REGEX)에서 M 으로 흡수 — 본 테이블 외.
 */
// 순수 숫자('1'~'5')는 의도적으로 제외 — normalizeSizeLabel 의 bare-number NONE 가드가
//   tryCanonical 이전에 모든 순수 숫자를 가로채므로 dead config 가 된다(호수는 HOSU_REGEX 가 처리).
const CANONICAL_SYNONYMS: Record<SizeCanonical, string[]> = {
  S: [
    '소형', '소', '스몰', 's', '소형견', '초소형',
    'xs', 'ss', 'extra small', 'extra-small', 'x-small', 'extrasmall',
    '1size', 'one(small)', '티컵', 'teacup',
  ],
  M: [
    '중형', '중', '미디움', '미디엄', 'medium', 'm', '중형견', '중소형',
    'standard', '레귤러', 'regular', '보통',
    // FREE/단일/공용 류 (FREE_SIZE_REGEX 빠른경로가 0.5 로 선처리하나, 변형 커버리지 위해 동의어도 보존).
    'free', '프리', '프리사이즈', 'free size', 'freesize',
    '단일', '단일사이즈', 'onesize', 'one size', 'one-size', 'os', '공용', '공용사이즈',
  ],
  L: [
    '대형', '대', '라지', 'large', 'l', '대형견', '대형견(소)', '중대형', 'large size',
  ],
  XL: [
    '특대', '특대형', '엑스라지', 'extra large', 'extra-large', 'extralarge',
    'xl', 'x-l', 'x-large', '대형견(대)',
    '점보(소)', '왕대',
    // realism 리뷰: '빅'/'big' 은 한국 펫의류에서 통상 최대치 의미 → XL 로 흡수.
    '빅', 'big', '빅사이즈',
  ],
  '2XL': [
    '왕특대', '왕왕특대', '초대형', '투엑스라지', 'xxl', '2xl', '2x', 'xx-l',
    'double extra large', 'double-xl', '초대형견', '점보', '점보특대', 'jumbo',
    '최대', '맥스',
    // realism 리뷰: 초대형 동의어 보강 (누락 시 대형견 제품 NONE 강등).
    'xxxl', '3xl', '3x', '4xl', 'xxxxl',
  ],
};

/**
 * 호수(號) → 캐노니컬 버킷 매핑 (설계 입력 hosuMapping 그대로).
 *   사장 확정: 1호=가장 작음. 단 한국 펫의류 호수 체계는 브랜드별 비표준이라 conf 0.4 저신뢰.
 *   가능하면 cm 실측 재정규화 권장 (호수→cm 직접 변환은 금지).
 */
const HOSU_MAPPING: Record<string, SizeCanonical> = {
  '1': 'S',
  '2': 'M',
  '3': 'L',
  '4': 'XL',
  '5': '2XL',
  // realism 리뷰: 대형견 호수(6·7) 보강 — 2XL 로 clamp (누락 시 대형 제품 NONE 손실). conf 0.4 저신뢰 유지.
  '6': '2XL',
  '7': '2XL',
};

/**
 * 캐노니컬 정확매칭용 역인덱스 (synonym → bucket).
 *   부분매칭 시 'XXL'→'XL' 오흡수를 피하려고 정확매칭을 선행한다 (설계 안전장치 정합).
 *   모듈 로드 시 1회 구성.
 */
const SYNONYM_TO_BUCKET: Map<string, SizeCanonical> = (() => {
  const m = new Map<string, SizeCanonical>();
  // 큰 사이즈를 먼저 등록하면 동일 키 충돌 시 작은 사이즈로 덮어쓰이지 않게 — 단 설계 입력은
  // 토큰 중복이 없으므로 등록 순서는 무관. 명시적으로 S→2XL 순회.
  (Object.keys(CANONICAL_SYNONYMS) as SizeCanonical[]).forEach((bucket) => {
    for (const syn of CANONICAL_SYNONYMS[bucket]) {
      const key = syn.trim().toLowerCase();
      if (!m.has(key)) m.set(key, bucket);
    }
  });
  return m;
})();

// ── 측정값 추출 정규식 (설계 입력 measureRegexes 그대로) ──────────────────────────────
//   소문자 + NFKC 된 문자열에 적용. 단위 토큰(cm/센티/㎝)은 옵셔널.
// 라벨 정규식 (parsing 리뷰 fix 3종 반영):
//   ① 라벨 alternation 에 '가슴둘레' 등 '둘레/길이' 접미 표기 포함 + 라벨~숫자 사이 선택적 '둘레/길이' 흡수.
//   ② 부정 룩비하인드 (?<![가-힣]) — '발목'/'손목'(→목), '뒷등'(→등) 같은 합성어 오탐 차단.
//   ③ 캡처 직후 부정 룩어헤드 (?!\d) — '목 100'→'10' 같은 prefix-truncation 차단(전체 숫자 거부).
const CHEST_REGEX = /(?<![가-힣])(?:가슴둘레|가슴|흉위|chest)\s*(?:둘레)?\s*[:=]?\s*(\d{2,3}(?:\.\d)?)(?!\d)\s*(?:cm|센티|㎝)?/i;
const NECK_REGEX = /(?<![가-힣])(?:목둘레|목|넥|neck)\s*(?:둘레)?\s*[:=]?\s*(\d{1,2}(?:\.\d)?)(?!\d)\s*(?:cm|센티|㎝)?/i;
const BACK_REGEX = /(?<![가-힣])(?:등길이|등둘레|등|백|back)\s*(?:둘레|길이)?\s*[:=]?\s*(\d{2,3}(?:\.\d)?)(?!\d)\s*(?:cm|센티|㎝)?/i;
/** 라벨 없는 단일 cm 값(가슴둘레로 추정, conf 강등). '40cm' → 40. (?!\d) 로 '3800cm' 류 거부. */
const BARE_CM_REGEX = /^\s*(\d{2,3}(?:\.\d)?)\s*(?:cm|센티|㎝)\s*$/i;

// ── 범위 가드 ─────────────────────────────────────────────────────────────────────────
//   추출 숫자가 합리적 cm 범위를 벗어나면 해당 축 추출 무효화 (셀러 오타/단위 혼동 차단).
const CHEST_GUARD = /^(?:1[5-9]|[2-9]\d|1[01]\d|110)(?:\.\d)?$/; // 15~110cm (realism 리뷰: 대형견 가슴 95~110 포함)
const NECK_GUARD = /^(?:[1-9]|[1-5]\d|60)(?:\.\d)?$/; // 1~60cm
const BACK_GUARD = /^(?:1\d|[2-9]\d|1[0-2]\d|130)(?:\.\d)?$/; // 10~130cm

// ── 호수 단독 라벨 (숫자 + '호'). '1호', '70호' 등 ─────────────────────────────────────
const HOSU_REGEX = /^(\d{1,3})\s*호$/;

// ── FREE/단일/onesize 류 (NFKC + 소문자 후) — M 으로 흡수, 측정 가드 스킵 ─────────────
const FREE_SIZE_REGEX = /^(?:free|free\s?size|fr|단일|단일사이즈|원사이즈|onesize|one\s?size)$/i;

/**
 * 전처리 (설계 입력 preprocess 1~9 정합).
 *   1) null/undefined/비문자열 가드는 호출부에서 선행.
 *   2) NFKC 정규화 (전각 숫자/영문/괄호 → 반각).
 *   3) trim + 내부 연속 공백 단일화.
 *   반환: { lower: 소문자화 비교용, raw: NFKC+trim 원본(대소문자 보존, 미사용 시 디버깅용) }.
 */
function preprocess(raw: string): { lower: string; normalized: string } {
  const nfkc = raw.normalize('NFKC');
  const collapsed = nfkc.trim().replace(/\s+/g, ' ');
  return { lower: collapsed.toLowerCase(), normalized: collapsed };
}

/**
 * 노이즈 토큰 제거 (preprocess 7번) — '사이즈'/'size'/'옵션'/'호수' 군더더기 제거.
 *   단 '호'(숫자 직후) 는 호수 파서가 우선 소비하므로 여기서 제거하지 않는다.
 *   ⚠️ 'size' 는 영문 단어경계(\b)로만 제거 — 'onesize'/'freesize' 같은 합성 synonym 내부의
 *      'size' 가 잘려나가 매칭 누락되는 것을 차단. 한글 '사이즈'/'옵션'/'호수' 는 경계 무관 제거.
 */
function stripNoise(s: string): string {
  return s
    .replace(/(사이즈|옵션|호수)/g, ' ')
    .replace(/\bsize\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 괄호/특수문자 → 공백 치환 (preprocess 6번). 'm(중형)' → 'm 중형', 's/m/l' → 's m l'.
 *   캐노니컬 매칭 단계 진입 직전에만 적용 (측정 정규식은 괄호 보존 상태에서 선적용).
 */
function stripPunctuation(s: string): string {
  return s
    .replace(/[()[\]{}（）.,/\\·~_-]/g, ' ')
    .replace(/(?:cm|센티|㎝)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 범위 가드 통과 시 number, 실패 시 undefined.
 */
function guardedNumber(matched: string | undefined, guard: RegExp): number | undefined {
  if (matched === undefined) return undefined;
  if (!guard.test(matched)) return undefined;
  return Number(matched);
}

/**
 * 측정값 추출 시도 (우선순위 ①).
 *   가슴/목/등 라벨+숫자 + 범위 가드 통과 → measures(0.9).
 *   라벨 없는 단일 cm → chest 추정(0.7 강등).
 *   하나도 못 뽑으면 undefined.
 */
function tryMeasure(lower: string): SizeNormalizeResult | undefined {
  const chest = guardedNumber(CHEST_REGEX.exec(lower)?.[1], CHEST_GUARD);
  const neck = guardedNumber(NECK_REGEX.exec(lower)?.[1], NECK_GUARD);
  const back = guardedNumber(BACK_REGEX.exec(lower)?.[1], BACK_GUARD);

  const measures: SizeMeasures = {};
  if (chest !== undefined) measures.chest = chest;
  if (neck !== undefined) measures.neck = neck;
  if (back !== undefined) measures.back = back;

  if (Object.keys(measures).length > 0) {
    return { measures, confidence: CONFIDENCE.measureExtract, source: 'MEASURE' };
  }

  // 라벨 없는 단일 cm → chest 추정 (강등 0.7). 범위 가드도 동일 적용.
  const bare = guardedNumber(BARE_CM_REGEX.exec(lower)?.[1], CHEST_GUARD);
  if (bare !== undefined) {
    return { measures: { chest: bare }, confidence: CONFIDENCE.bareCmDemoted, source: 'MEASURE' };
  }

  return undefined;
}

/**
 * 호수 매핑 시도 (우선순위 ③).
 *   '1호'~'5호' → S~2XL (conf 0.4). 매핑표 밖 호수('70호' 등)는 버킷 미산출 — 본 모듈은
 *   설계상 1~5호만 매핑하므로 그 외 호수는 NONE 으로 폴백(호수→cm 직접 변환 금지).
 */
function tryHosu(lower: string): SizeNormalizeResult | undefined {
  const m = HOSU_REGEX.exec(lower);
  if (!m) return undefined;
  const bucket = HOSU_MAPPING[m[1]];
  if (!bucket) return undefined; // 매핑표 밖 호수 → 미산출 (NONE 폴백)
  return { canonical: bucket, confidence: CONFIDENCE.hosu, source: 'HOSU' };
}

/**
 * 캐노니컬 synonyms 매칭 시도 (우선순위 ②).
 *   정확매칭 선행(부분매칭 'XXL'→'XL' 오흡수 차단) → 실패 시 토큰 단위 정확매칭.
 *   FREE 류는 호출부에서 선처리되어 여기 도달 시점에 M 으로 흡수돼 있다(별도 분기).
 */
function tryCanonical(lower: string): SizeNormalizeResult | undefined {
  // 1) 전체 문자열 정확매칭 ('소형', 'm', 'medium' 등).
  const exact = SYNONYM_TO_BUCKET.get(lower);
  if (exact) return { canonical: exact, confidence: CONFIDENCE.canonical, source: 'CANONICAL' };

  // 2) 괄호/특수문자 제거 후 토큰 분해 정확매칭 ('m(중형)' → 'm 중형' → 'm' 매칭).
  const cleaned = stripPunctuation(lower);
  if (cleaned.length === 0) return undefined;
  if (cleaned !== lower) {
    const exact2 = SYNONYM_TO_BUCKET.get(cleaned);
    if (exact2) return { canonical: exact2, confidence: CONFIDENCE.canonical, source: 'CANONICAL' };
  }

  // 3) 공백 분해 토큰별 정확매칭 — 첫 매칭 채택. 충돌 토큰은 큰 사이즈 우선 흡수.
  const tokens = cleaned.split(' ').filter((t) => t.length > 0);
  let best: SizeCanonical | undefined;
  for (const t of tokens) {
    const b = SYNONYM_TO_BUCKET.get(t);
    if (b) {
      // 큰 사이즈 우선(2XL > XL > L > M > S) — 'S(대형)' 류 충돌은 호출부에서 별도 검토 플래그.
      if (best === undefined || BUCKET_ORDER[b] > BUCKET_ORDER[best]) best = b;
    }
  }
  if (best) return { canonical: best, confidence: CONFIDENCE.canonical, source: 'CANONICAL' };

  return undefined;
}

/** 버킷 크기 순서 (충돌 시 큰 사이즈 우선 선택용). */
const BUCKET_ORDER: Record<SizeCanonical, number> = { S: 0, M: 1, L: 2, XL: 3, '2XL': 4 };

/**
 * 의류 사이즈 라벨 정규화 엔트리포인트.
 *
 * 우선순위:
 *   ① 측정값 추출 (measures + conf 0.9 / bare cm 0.7, source MEASURE)
 *   ② FREE/단일 류 → M 흡수 (conf 0.6, source CANONICAL)
 *   ③ 캐노니컬 synonyms 매칭 (conf 0.6, source CANONICAL)
 *   ④ 호수 매핑 (conf 0.4, source HOSU)
 *   ⑤ 실패 (source NONE, conf 0)
 *
 * @param raw 셀러 자유 사이즈 라벨 (null/undefined/비문자 안전).
 * @returns 정규화 결과. 실패 시 { confidence: 0, source: 'NONE' }.
 */
export function normalizeSizeLabel(raw: string): SizeNormalizeResult {
  // preprocess 1) null/undefined/비문자열 가드 → 즉시 NONE.
  if (raw === null || raw === undefined || typeof raw !== 'string') {
    return { confidence: CONFIDENCE.fail, source: 'NONE' };
  }
  // 길이 상한 가드 (ReDoS 1차 방어) — 외부 공급사 응답(untrusted)에 기형 라벨이 와도
  //   정규식 backtracking 폭주를 차단. 정상 사이즈 라벨은 MAX_LABEL_LENGTH 이내.
  if (raw.length > MAX_LABEL_LENGTH) {
    return { confidence: CONFIDENCE.fail, source: 'NONE' };
  }

  const { lower } = preprocess(raw);
  // 빈문자열/공백만 → NONE (측정/캐노니컬 시도 안 함).
  if (lower.length === 0) {
    return { confidence: CONFIDENCE.fail, source: 'NONE' };
  }

  // ① 측정값 추출 (가장 권위) — 괄호 보존 상태(lower)에서 선적용.
  const measure = tryMeasure(lower);
  if (measure) return measure;

  // 측정 실패 후 노이즈 제거 (캐노니컬/호수/FREE 판정용).
  const denoised = stripNoise(lower);
  if (denoised.length === 0) {
    return { confidence: CONFIDENCE.fail, source: 'NONE' };
  }

  // 숫자만 (단위/축 라벨/호 전부 없음) → 단위 모호로 NONE (임의 판단 금지).
  if (/^\d+(?:\.\d+)?$/.test(denoised)) {
    return { confidence: CONFIDENCE.fail, source: 'NONE' };
  }

  // ② FREE/단일/onesize 류 → M 흡수 (측정 가드 스킵). 실측 불명확이라 conf 0.5 (canonical 0.6 보다 강등).
  if (FREE_SIZE_REGEX.test(denoised)) {
    return { canonical: 'M', confidence: CONFIDENCE.free, source: 'CANONICAL' };
  }

  // ④ 호수 단독 (캐노니컬보다 먼저 — '1호'가 '1'(S synonym) 로 우연 매칭되어 0.6 으로
  //    과대평가되는 것을 차단. 호수는 conf 0.4 저신뢰가 정직한 신호.)
  const hosu = tryHosu(denoised);
  if (hosu) return hosu;

  // ③ 캐노니컬 synonyms 매칭.
  const canonical = tryCanonical(denoised);
  if (canonical) return canonical;

  // ⑤ 실패.
  return { confidence: CONFIDENCE.fail, source: 'NONE' };
}
