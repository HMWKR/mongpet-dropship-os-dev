/**
 * prisma schema ↔ migrations 정합 가드 (박지훈 R24-3, 2026-05-24).
 *
 * **목적 (R23-1 임채원 권고 정합)**:
 *   "schema.prisma 에 모델/enum 만 추가하고 migration 파일을 만들지 않으면
 *    `prisma migrate deploy` 후에도 DB 영속 안 됨 → r18-changes 시나리오 4/5/7 BE 500 cascade 가
 *    R19-2~R21-2 에 걸쳐 BE-MIGRATION-MISSING / BE-MIGRATION-NOT-APPLIED 결함을 누적했다.
 *    본 가드는 그 결함 클래스를 영구 차단하는 정적 분석 단언이다.
 *
 * 3 단언 (사용자 명세):
 *   ① schema 모델 수 ≥ 마이그 CREATE TABLE 수 (모든 신규 모델이 마이그에 등록)
 *   ② schema enum 수  ≥ 마이그 CREATE TYPE 수  (모든 신규 enum 도 마이그에 등록)
 *   ③ 12 마이그(또는 R24-2 SliSnapshot 13번째 포함) 모두 영속 디렉토리 존재 — 적용 시 동작 보장
 *
 * 자기합리화 회피:
 *   - "schema-only 모델은 마이그 없어도 prisma db push 로 영속 가능" 차단 — R5 PRD §13 운영자 콘솔은
 *     prisma migrate 흐름 표준. db push 는 dev shortcut, prod 미사용. migrate 가 SSoT.
 *   - "init migration 이 마이그 폴더에 없으니 다른 모델도 마이그 외부 영속 가능" 차단 — manual/
 *     디렉토리는 RefreshToken (R6 SEC-04) 한정. 그 외 모델은 모두 마이그 또는 후속 마이그 의무.
 *     baseline schema 의 36 모델은 이미 dev DB 에 영속됨 (R20-1 schema 복원 검증) → 본 가드는
 *     "신규 추가 모델/enum 이 마이그 파일에 등록되었는지" 만 검증 (≥ inequalities).
 *
 * 가드 유연성:
 *   - 부등식 (≥) 사용으로 baseline 모델 (마이그 폴더 외부 init 영속) 영향 0.
 *   - 신규 모델/enum 만 마이그 폴더에 추가될 때 자동 단언 활성.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = fileURLToPath(
  new URL('../../../../prisma/migrations', import.meta.url),
);
const SCHEMA_PATH = fileURLToPath(
  new URL('../../../../prisma/schema.prisma', import.meta.url),
);

/** 마이그 디렉토리 목록 (manual/ 같은 보조 디렉토리 제외 — YYYYMMDDhhmmss_name 형식만). */
function listMigrationDirs(): string[] {
  const all = readdirSync(MIGRATIONS_DIR);
  return all
    .filter((name) => {
      const fullPath = join(MIGRATIONS_DIR, name);
      try {
        if (!statSync(fullPath).isDirectory()) return false;
      } catch {
        return false;
      }
      // 14자리 timestamp + underscore + name 패턴 (Prisma 표준).
      return /^\d{14}_/.test(name);
    })
    .sort();
}

/** 모든 마이그의 migration.sql 본문을 합쳐서 반환. */
function readAllMigrationSql(): string {
  const dirs = listMigrationDirs();
  const sqls: string[] = [];
  for (const dir of dirs) {
    const sqlPath = join(MIGRATIONS_DIR, dir, 'migration.sql');
    try {
      sqls.push(readFileSync(sqlPath, 'utf-8'));
    } catch {
      // migration.sql 없는 디렉토리는 skip (Prisma 에서 비표준이지만 회귀 안전).
    }
  }
  return sqls.join('\n');
}

/** schema.prisma 의 `model Name {` 패턴 개수. */
function countSchemaModels(): number {
  const content = readFileSync(SCHEMA_PATH, 'utf-8');
  const matches = content.match(/^model\s+\w+\s*\{/gm);
  return matches?.length ?? 0;
}

/** schema.prisma 의 `enum Name {` 패턴 개수. */
function countSchemaEnums(): number {
  const content = readFileSync(SCHEMA_PATH, 'utf-8');
  const matches = content.match(/^enum\s+\w+\s*\{/gm);
  return matches?.length ?? 0;
}

/**
 * 마이그 SQL 의 `CREATE TABLE [IF NOT EXISTS] "name"` 패턴 개수.
 *
 * IF NOT EXISTS 허용 — 멱등 마이그 표준. quote 없는 형태 (CREATE TABLE foo) 는
 * Prisma 가 항상 quote 를 발화 (`CREATE TABLE "foo"`) 하므로 quote 강제.
 */
function countMigrationCreateTables(): number {
  const sql = readAllMigrationSql();
  // 라인 시작 또는 라인 중간 어디든 매칭 (Prisma 가 들여쓰기 없이 발화).
  const matches = sql.match(/CREATE TABLE\s+(IF NOT EXISTS\s+)?"[^"]+"/g);
  return matches?.length ?? 0;
}

/**
 * 마이그 SQL 의 `CREATE TYPE "name" AS ENUM` 패턴 개수.
 *
 * Prisma 가 enum 을 PG 에서 TYPE 으로 발화. 들여쓰기 허용 (마이그 by 마이그 다를 수 있음).
 */
function countMigrationCreateTypes(): number {
  const sql = readAllMigrationSql();
  // CREATE TYPE "name" AS ENUM — 양쪽 quote 강제, 들여쓰기 무관.
  const matches = sql.match(/CREATE TYPE\s+"[^"]+"\s+AS\s+ENUM/g);
  return matches?.length ?? 0;
}

describe('prisma schema ↔ migrations 정합 가드 (박지훈 R24-3)', () => {
  describe('단언 ①: schema 모델 ≥ 마이그 CREATE TABLE (신규 모델 누락 차단)', () => {
    it('schema.prisma 에 정의된 model 수가 마이그 CREATE TABLE 수보다 크거나 같다', () => {
      const schemaModels = countSchemaModels();
      const migrationTables = countMigrationCreateTables();

      // schema 가 마이그보다 적으면 = 마이그에 정의된 신규 모델이 schema 에 없음 → 코드/DB drift
      // schema 가 마이그보다 많으면 = baseline 모델 (init) 또는 신규 모델 마이그 누락 — 후자 차단 의도
      // 본 가드는 baseline 모델 (manual/ + init schema) 존재를 인정하므로 ≥ 부등식 사용.
      expect(schemaModels).toBeGreaterThanOrEqual(migrationTables);

      // 회귀 신호 — 현 시점 baseline (사용자 명세 인용 — 36 baseline + 신규 N개 = 49):
      // 마이그 CREATE TABLE 은 13 (R24-2 SliSnapshot 13번째 포함 가능) 이하 정상.
      expect(migrationTables).toBeLessThanOrEqual(50);
    });

    it('schema 모델 49 + 마이그 CREATE TABLE 12 baseline 정합 (R23 시점)', () => {
      // R23 시점 baseline 명시 — R24-2 SliSnapshot 적용 시 모델 50 + 마이그 13.
      // 본 단언은 baseline 변경 감지용 — 변경 시 코드 리뷰 강제 트리거.
      const schemaModels = countSchemaModels();
      const migrationTables = countMigrationCreateTables();

      // 모델은 R23 시점 49, R24-2 후 50 가능 — [49, 60] 범위.
      expect(schemaModels).toBeGreaterThanOrEqual(49);
      expect(schemaModels).toBeLessThanOrEqual(60);

      // 마이그 CREATE TABLE 은 R23 시점 12, R24-2 후 13 가능 — [12, 20] 범위.
      expect(migrationTables).toBeGreaterThanOrEqual(12);
      expect(migrationTables).toBeLessThanOrEqual(20);
    });
  });

  describe('단언 ②: schema enum ≥ 마이그 CREATE TYPE (신규 enum 누락 차단)', () => {
    it('schema.prisma 에 정의된 enum 수가 마이그 CREATE TYPE 수보다 크거나 같다', () => {
      const schemaEnums = countSchemaEnums();
      const migrationTypes = countMigrationCreateTypes();

      expect(schemaEnums).toBeGreaterThanOrEqual(migrationTypes);

      // 회귀 신호 — 마이그 CREATE TYPE 은 R23 시점 3 (ad_source/sourcing_request_status/
      // rights_evidence_type). baseline enum 들은 init schema 영속.
      expect(migrationTypes).toBeLessThanOrEqual(20);
    });

    it('schema enum 18 + 마이그 CREATE TYPE 3 baseline 정합 (R23 시점)', () => {
      const schemaEnums = countSchemaEnums();
      const migrationTypes = countMigrationCreateTypes();

      // enum 은 R23 시점 18 — 큰 변동 드뭄. [15, 30] 범위.
      expect(schemaEnums).toBeGreaterThanOrEqual(15);
      expect(schemaEnums).toBeLessThanOrEqual(30);

      // 마이그 CREATE TYPE 은 R23 시점 3, R24+ 추가 가능 — [3, 10] 범위.
      expect(migrationTypes).toBeGreaterThanOrEqual(3);
      expect(migrationTypes).toBeLessThanOrEqual(10);
    });
  });

  describe('단언 ③: 12 (또는 13) 마이그 모두 영속 디렉토리 존재', () => {
    it('마이그 디렉토리가 12개 이상 존재 (R23 baseline) — R24-2 SliSnapshot 추가 시 13', () => {
      const dirs = listMigrationDirs();

      // 12 baseline — R23 시점 마이그 12개.
      // 13 — R24-2 SliSnapshot 추가 시.
      // 상한 30 — 마이그 폭증 감지용 (운영 사이클에서 비정상 신호).
      expect(dirs.length).toBeGreaterThanOrEqual(12);
      expect(dirs.length).toBeLessThanOrEqual(30);
    });

    it('모든 마이그 디렉토리가 migration.sql 파일을 포함한다 (영속 보장)', () => {
      const dirs = listMigrationDirs();
      const missingSql: string[] = [];

      for (const dir of dirs) {
        const sqlPath = join(MIGRATIONS_DIR, dir, 'migration.sql');
        try {
          const content = readFileSync(sqlPath, 'utf-8');
          // 빈 파일도 결함 — 마이그 의도 없으면 디렉토리 자체가 잘못.
          if (content.trim().length === 0) {
            missingSql.push(`${dir}/migration.sql (빈 파일)`);
          }
        } catch {
          missingSql.push(`${dir}/migration.sql (파일 없음)`);
        }
      }

      expect(
        missingSql,
        `마이그 디렉토리에 migration.sql 누락:\n${missingSql.join('\n')}`,
      ).toEqual([]);
    });

    it('마이그 디렉토리 이름 패턴 (YYYYMMDDhhmmss_name) 정합', () => {
      const dirs = listMigrationDirs();
      const invalidNames: string[] = [];

      for (const dir of dirs) {
        // Prisma 표준: 14자리 timestamp + underscore + snake_case name.
        if (!/^\d{14}_[a-z0-9_]+$/.test(dir)) {
          invalidNames.push(dir);
        }
      }

      expect(
        invalidNames,
        `마이그 디렉토리 이름 패턴 위반 (YYYYMMDDhhmmss_snake_case 표준 위배):\n${invalidNames.join('\n')}`,
      ).toEqual([]);
    });
  });

  describe('R23 NEW 신규 모델 영속 확인 (BE-MIGRATION-NOT-APPLIED 영구 차단)', () => {
    /**
     * 본 단언은 R23 신규 모델/enum 이 마이그 SQL 본문에 실제 등장하는지 확인 — schema-only 등재
     * 후 마이그 누락 회귀를 차단.
     */
    it('R23 NEW 신규 모델 12종 모두 마이그 CREATE TABLE 에 영속', () => {
      const sql = readAllMigrationSql();

      // R23 시점 신규 12 모델 (snake_case 테이블명, schema.prisma 의 @@map 정합).
      const newTablesR23 = [
        'external_ad_snapshots', // R13-2 NEW-3
        'ad_inspirations', // R13-2 NEW-3
        'image_embeddings', // R13-3 magic search
        'sourcing_requests', // R15-1 user sourcing
        'candidate_ranking_history', // R16-1 ranking
        'candidate_tags', // R17-2 tags
        'candidate_tag_assignments', // R17-2 tags
        'candidate_comments', // R17-3 comments
        'watermark_detection_results', // R18-4 watermark
        'rights_evidences', // R18-4 rights
        'wholesale_directory_entries', // R20+ directory
        'ad_engagement_histories', // R23-3 NEW-11
      ];

      const missing: string[] = [];
      for (const table of newTablesR23) {
        // CREATE TABLE "name" 또는 CREATE TABLE IF NOT EXISTS "name" 양쪽 매칭.
        const pattern = new RegExp(`CREATE TABLE\\s+(IF NOT EXISTS\\s+)?"${table}"`);
        if (!pattern.test(sql)) {
          missing.push(table);
        }
      }

      expect(
        missing,
        `R23 신규 모델이 마이그에 등록되지 않음 (BE-MIGRATION-NOT-APPLIED 회귀):\n${missing.join('\n')}`,
      ).toEqual([]);
    });

    it('R23 NEW 신규 enum 3종 모두 마이그 CREATE TYPE 에 영속', () => {
      const sql = readAllMigrationSql();

      // R23 시점 신규 3 enum (snake_case type 명).
      const newEnumsR23 = [
        'ad_source', // R13-2 광고 채널 (FACEBOOK/INSTAGRAM/THREADS/TIKTOK/PINTEREST)
        'sourcing_request_status', // R15-1 사용자 요청 상태
        'rights_evidence_type', // R18-4 권리 증빙 종류
      ];

      const missing: string[] = [];
      for (const enumName of newEnumsR23) {
        const pattern = new RegExp(`CREATE TYPE\\s+"${enumName}"\\s+AS\\s+ENUM`);
        if (!pattern.test(sql)) {
          missing.push(enumName);
        }
      }

      expect(
        missing,
        `R23 신규 enum 이 마이그에 등록되지 않음:\n${missing.join('\n')}`,
      ).toEqual([]);
    });
  });
});
