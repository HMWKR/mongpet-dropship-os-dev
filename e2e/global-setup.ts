/**
 * Playwright globalSetup — DEV-STALE-CHUNK-RECURRENT 환경 결함 차단 (박지훈, 2026-05-24).
 *
 * 결함 맥락:
 *   - `dev:fe` (next dev :3002) 가 장시간 가동되면 `.next` 캐시 + fast refresh 상태가
 *     누적되어 HTTP 000(no response) / 청크 stale 응답을 반환.
 *   - 증상: E2E spec 의 `getByRole('heading', ...).toBeVisible()` 가 일괄 fail.
 *     동일 spec 이 서버 재기동 후 즉시 PASS (sourcing 4/4 in 11.1s 실증).
 *   - 누적 증거: 메인 walk owner project 8 fail → 16 fail (누적 stale 가설 강화).
 *
 * 해결 전략 (옵션 1: 로컬 pre-E2E hook):
 *   - 매 E2E 실행 전 dev:fe(:3002) 프로세스 kill → `.next` 디렉토리 삭제 → dev:fe 재기동 →
 *     `/login` 200 응답까지 헬스체크. **stale chunk 누적 0 보장**.
 *   - 사용자 dev:fe 별도 가동 시 충돌 회피 — `PLAYWRIGHT_BOOT_DEV` 환경변수 opt-in.
 *     - default(미설정): 본 hook 은 헬스체크만 수행. 기존 reuseExistingServer 흐름 유지.
 *     - `PLAYWRIGHT_BOOT_DEV=1`: hard-reset 모드 (kill → clean → reboot → wait).
 *     - `PLAYWRIGHT_BOOT_DEV=skip`: 헬스체크조차 skip (수동 검증 시).
 *
 * 충돌 시나리오 (사용자 별도 dev:fe 가동 중):
 *   - `PLAYWRIGHT_BOOT_DEV=1` 로 호출하면 사용자 dev:fe 가 강제 종료됨 — **사용자 의도와 충돌**.
 *   - 따라서 default 는 비파괴적(헬스체크만). 사용자가 stale 진단 시에만 opt-in.
 *   - CI 환경(GitHub Actions)은 별도 ci.yml 에서 `npm start` (prod build) 로 가동 — 본 hook 무관.
 *
 * BE 는 본 hook 범위 밖 — BE 는 별도 사이클 (auth-cookies hot reload 영향 적음 + tsx watch
 * 안정성 양호). FE 한정.
 *
 * 장기 의제 (별도 사이클):
 *   - 옵션 2: CI 는 prod build (NODE_ENV=production 양쪽 일치 → R5 cookie-name mismatch 해소).
 *   - 옵션 3: Next.js fast refresh 안정성 — 외부 의제 (Next.js upstream 의존).
 *   - 옵션 4 SSoT 헬퍼: dev:be 까지 일괄 관리하는 process supervisor (PM2 / concurrently) 도입.
 */
import { spawn } from 'node:child_process';
import { rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const FE_PORT = Number(process.env.E2E_FE_PORT ?? 3002);
const FE_HEALTH_URL = `http://localhost:${FE_PORT}/login`;
const PROJECT_ROOT = process.cwd();
const NEXT_CACHE_DIR = join(PROJECT_ROOT, '.next');

// 헬스체크: GET /login 200 까지 폴링. timeout(default 60s) 초과 시 throw.
// detectStale=true 시 5xx 응답을 stale chunk 결함으로 분류 + 별도 throw (R21-2 박지훈 강화).
async function waitForFEHealth(
  timeoutMs = 60_000,
  intervalMs = 1_000,
  options: { detectStale?: boolean } = {},
): Promise<boolean> {
  const start = Date.now();
  let lastStatus: number | string = 'n/a';
  let staleSignalCount = 0;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(FE_HEALTH_URL, { method: 'GET' });
      lastStatus = res.status;
      if (res.status === 200) {
        const elapsed = ((Date.now() - start) / 1000).toFixed(1);
        // eslint-disable-next-line no-console
        console.log(`[globalSetup] FE health OK in ${elapsed}s (status=200)`);
        return true;
      }
      // R21-2 (박지훈): /login 이 5xx 응답 — DEV-STALE-CHUNK 의심 신호.
      // 3회 연속 5xx 면 stale 확정 → PLAYWRIGHT_BOOT_DEV=1 권고 throw.
      if (options.detectStale && res.status >= 500 && res.status < 600) {
        staleSignalCount += 1;
        if (staleSignalCount >= 3) {
          throw new Error(
            `[globalSetup] DEV-STALE-CHUNK 의심 — /login 이 3회 연속 ${res.status} 응답. ` +
              `\`PLAYWRIGHT_BOOT_DEV=1\` 환경변수로 hard-reset 권장 또는 ` +
              `\`Remove-Item -Recurse -Force .next; npm run dev:fe\` 수동 클린.`,
          );
        }
      }
    } catch (err) {
      lastStatus = err instanceof Error ? err.message : 'unknown';
      // throw 메시지에 DEV-STALE-CHUNK 가 들어있으면 즉시 재throw (재시도 의미 없음).
      if (lastStatus.includes('DEV-STALE-CHUNK')) {
        throw err;
      }
    }
    await sleep(intervalMs);
  }
  throw new Error(
    `[globalSetup] FE health failed — last status=${lastStatus}, ` +
      `${FE_HEALTH_URL} did not return 200 within ${timeoutMs}ms`,
  );
}

// Windows: netstat + taskkill 로 :3002 점유 프로세스 종료.
// Unix: lsof + kill (CI 환경 호환). spawnSync 단순 호출, 실패해도 다음 단계 진행(idempotent).
async function killPortListener(port: number): Promise<void> {
  const isWin = process.platform === 'win32';
  // eslint-disable-next-line no-console
  console.log(`[globalSetup] Killing :${port} listener (platform=${process.platform})...`);

  if (isWin) {
    // PowerShell: Get-NetTCPConnection 으로 PID 조회 후 Stop-Process.
    const cmd = `Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }`;
    await new Promise<void>((resolve) => {
      const proc = spawn('powershell', ['-NoProfile', '-Command', cmd], {
        stdio: 'ignore',
        shell: false,
      });
      proc.on('close', () => resolve());
      proc.on('error', () => resolve());
    });
  } else {
    // Unix: lsof -ti:PORT | xargs kill -9
    await new Promise<void>((resolve) => {
      const proc = spawn('sh', ['-c', `lsof -ti:${port} | xargs -r kill -9`], {
        stdio: 'ignore',
      });
      proc.on('close', () => resolve());
      proc.on('error', () => resolve());
    });
  }

  // kill 후 OS 가 포트 해제할 시간 부여(Windows TIME_WAIT 약 1-2s).
  await sleep(2_000);
}

// dev:fe 백그라운드 가동 — detached, stdio ignore. 부모 프로세스 종료 후에도 살아남음.
// R21-2 (박지훈): Windows 에서 `spawn EINVAL` (npm.cmd + shell:false 호환성) 회피 — shell:true.
function spawnDevFE(): void {
  // eslint-disable-next-line no-console
  console.log('[globalSetup] Spawning dev:fe (next dev -p 3002)...');
  const isWin = process.platform === 'win32';
  const npmCmd = isWin ? 'npm.cmd' : 'npm';
  const child = spawn(npmCmd, ['run', 'dev:fe'], {
    cwd: PROJECT_ROOT,
    detached: true,
    stdio: 'ignore',
    // Windows 의 .cmd 파일을 spawn 으로 호출 시 shell:true 필요 (Node 16+ 보안 정책).
    shell: isWin,
    env: { ...process.env },
  });
  child.unref();
}

export default async function globalSetup(): Promise<void> {
  const mode = process.env.PLAYWRIGHT_BOOT_DEV ?? '';

  if (mode === 'skip') {
    // eslint-disable-next-line no-console
    console.log('[globalSetup] PLAYWRIGHT_BOOT_DEV=skip — 헬스체크 생략.');
    return;
  }

  if (mode === '1' || mode === 'true' || mode === 'reset') {
    // Hard-reset 모드 — kill → clean → reboot → wait.
    // eslint-disable-next-line no-console
    console.log('[globalSetup] PLAYWRIGHT_BOOT_DEV=1 — Hard reset 모드 진입.');

    await killPortListener(FE_PORT);

    // .next 캐시 삭제 — stale chunk 누적 차단.
    if (existsSync(NEXT_CACHE_DIR)) {
      // eslint-disable-next-line no-console
      console.log(`[globalSetup] Removing ${NEXT_CACHE_DIR}...`);
      try {
        rmSync(NEXT_CACHE_DIR, { recursive: true, force: true });
      } catch (err) {
        // Windows 에서 .next 가 lock 걸려있으면 retry 1회.
        // eslint-disable-next-line no-console
        console.warn(`[globalSetup] .next 삭제 1차 실패: ${err}. 2s 후 재시도...`);
        await sleep(2_000);
        rmSync(NEXT_CACHE_DIR, { recursive: true, force: true });
      }
    }

    spawnDevFE();
    // dev:fe 가 next dev 컴파일 + Ready 까지 ~10-30s 소요 — 60s timeout 여유.
    await waitForFEHealth(60_000, 1_000);
    return;
  }

  // Default: 헬스체크만 (사용자 또는 CI 가 별도 가동한 dev:fe / npm start 재사용).
  // R21-2 (박지훈): detectStale=true 활성 — /login 이 3회 연속 5xx 면 DEV-STALE-CHUNK
  // 의심 throw + PLAYWRIGHT_BOOT_DEV=1 권고 메시지. setup 단계에서 stale chunk 결함을
  // 가시화하여 setup fail 메시지를 명확화 (R20-2 발견 분류 자동화).
  // PLAYWRIGHT_NO_STALE_DETECT=1 로 본 가드 disable 가능 (디버그 시).
  const detectStale = process.env.PLAYWRIGHT_NO_STALE_DETECT !== '1';
  // eslint-disable-next-line no-console
  console.log(
    `[globalSetup] Default mode — FE 헬스체크${detectStale ? ' + stale 감지' : ''} ` +
      `(PLAYWRIGHT_BOOT_DEV=1 로 hard-reset 활성, PLAYWRIGHT_NO_STALE_DETECT=1 로 stale 감지 disable).`,
  );
  await waitForFEHealth(30_000, 1_000, { detectStale });
}
