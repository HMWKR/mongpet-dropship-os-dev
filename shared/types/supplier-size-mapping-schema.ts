/**
 * SupplierSizeMapping Zod 스키마 SSoT — BE/FE 공유.
 *
 * CR-fix S5-1 (frontend-review 2026-05-26, 이서현 fe-lead):
 *   기존: BE supplier-size-mappings.ts:54 / candidates.ts:1080 에 인라인 Zod.
 *         FE 는 useState + 수동 검증 — BE 와 룰 drift 표면.
 *   변경: shared/types/ 에 Zod SSoT 추출 → BE/FE 양쪽 import.
 *         RHF + zodResolver 로 FE 실시간 검증 + BE 동일 룰 영속.
 *
 * 검증 룰 (petfit 정합):
 *   - chest > 0 (petfit pipeline:494 REQUIRED_SIZE_AXES 필수).
 *   - neck/back/weightKgMin/weightKgMax optional + positive + finite.
 *   - weightKgMin <= weightKgMax (둘 다 있을 때만).
 *   - sizeLabel trim 1~50자.
 *   - unit trim 1~10자, default 'cm'.
 *   - notes 최대 500자.
 */
import { z } from 'zod';

// 5종 SourcePlatform (Prisma schema.prisma SourcePlatform enum 1:1 mirror).
export const SUPPLIER_PLATFORM_VALUES = ['DOMEGGOOK', 'OWNERCLAN', 'ONCH', 'DIRECT', 'OTHER'] as const;
export type SupplierPlatformValue = (typeof SUPPLIER_PLATFORM_VALUES)[number];

// 공통 weight 순서 refine (Min <= Max 둘 다 있을 때만).
const weightOrderRefine = (b: { weightKgMin?: number | null; weightKgMax?: number | null }) => {
  if (typeof b.weightKgMin === 'number' && typeof b.weightKgMax === 'number') {
    return b.weightKgMin <= b.weightKgMax;
  }
  return true;
};
const weightOrderMessage: { message: string; path: (string | number)[] } = {
  message: 'weightKgMin 은 weightKgMax 보다 작거나 같아야 합니다',
  path: ['weightKgMin'],
};

// ─── POST 생성 스키마 (BE supplier-size-mappings.ts:54 정합) ───────────────────
export const createSupplierSizeMappingSchema = z
  .object({
    supplierPlatform: z.enum(SUPPLIER_PLATFORM_VALUES),
    sizeLabel: z.string().trim().min(1, '사이즈 라벨 필수').max(50, '최대 50자'),
    chest: z.number().positive('chest 는 0보다 커야 합니다 (petfit 필수)').finite(),
    neck: z.number().positive().finite().optional().nullable(),
    back: z.number().positive().finite().optional().nullable(),
    weightKgMin: z.number().positive().finite().optional().nullable(),
    weightKgMax: z.number().positive().finite().optional().nullable(),
    unit: z.string().trim().min(1).max(10).default('cm'),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine(weightOrderRefine, weightOrderMessage);

export type CreateSupplierSizeMappingInput = z.infer<typeof createSupplierSizeMappingSchema>;

// ─── PATCH 갱신 스키마 (모든 필드 optional + 동일 refine) ──────────────────────
export const updateSupplierSizeMappingSchema = z
  .object({
    supplierPlatform: z.enum(SUPPLIER_PLATFORM_VALUES).optional(),
    sizeLabel: z.string().trim().min(1).max(50).optional(),
    chest: z.number().positive().finite().optional(),
    neck: z.number().positive().finite().nullable().optional(),
    back: z.number().positive().finite().nullable().optional(),
    weightKgMin: z.number().positive().finite().nullable().optional(),
    weightKgMax: z.number().positive().finite().nullable().optional(),
    unit: z.string().trim().min(1).max(10).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine(weightOrderRefine, weightOrderMessage);

export type UpdateSupplierSizeMappingInput = z.infer<typeof updateSupplierSizeMappingSchema>;

// ─── SizeChart PATCH (candidates/:id/size-chart, BE candidates.ts:1080 정합) ──
export const sizeChartRowSchema = z
  .object({
    label: z.string().trim().min(1, '라벨 필수').max(50, '최대 50자'),
    chest: z.number().positive('chest 는 0보다 커야 합니다 (petfit 필수)').finite(),
    neck: z.number().positive().finite().optional().nullable(),
    back: z.number().positive().finite().optional().nullable(),
    weightKgMin: z.number().positive().finite().optional().nullable(),
    weightKgMax: z.number().positive().finite().optional().nullable(),
  })
  .refine(weightOrderRefine, weightOrderMessage);

export type SizeChartRowSchemaInput = z.infer<typeof sizeChartRowSchema>;

export const sizeChartFormSchema = z.object({
  unit: z.string().trim().min(1).max(10),
  rows: z.array(sizeChartRowSchema).min(1, '최소 1개 행 필요').max(30, '최대 30개 행'),
  sourceConfidence: z.number().min(0).max(1).optional().default(1.0),
});

export type SizeChartFormInput = z.infer<typeof sizeChartFormSchema>;
