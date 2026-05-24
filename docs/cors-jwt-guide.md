# JWT / CORS / HSTS 운영 가이드

> MongPet CIG OS 의 인증·교차출처·전송보안 운영 절차. [`DEPLOY.md`](./DEPLOY.md) §운영 준비 체크리스트와 짝.

---

## 1. JWT_SECRET — 생성·교체·운영

### 1.1 생성

32-byte hex(64자). 둘 중 택1:

```bash
# 1) openssl (Linux/macOS/Git Bash)
openssl rand -hex 32

# 2) Node.js (Windows PowerShell 포함 cross-platform)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> 16-byte 이하는 brute-force 위협. 32-byte 미만은 거부 (운영 정책). [검증됨] `server/src/index.ts` `resolveJwtSecret` 가 production + dev fallback 동일 시 `process.exit(1)`.

### 1.2 저장

- **secrets store 만**: AWS SSM Parameter Store(SecureString) / GCP Secret Manager / HashiCorp Vault
- runtime 주입은 env 로만 — 디스크/이미지 layer 에 평문 저장 금지
- `.env*` 파일은 `.gitignore` 에 포함 ([검증됨])
- secrets 회전(rotation) 주기 — 의제 90일 권장 (운영 안정 후 도입)

### 1.3 교체 (rotation)

JWT_SECRET 을 교체하면 **모든 기존 토큰이 무효화**된다. 운영자는 재로그인 필요.

```
1) secrets store 에 새 JWT_SECRET 등록 (이전 버전 함께 보관 — 1주 회수 보존)
2) BE 인스턴스 rolling restart (env 갱신)
3) 운영자 공지 — 30분 내 재로그인 요청
4) 이전 토큰 회수 확인 후 1주 뒤 이전 버전 secret 삭제
```

> 무중단을 위한 다중 키 검증(JWKS)은 본 라운드 미구현. 의제로 추적.

### 1.4 토큰 수명

- 현재: `12h` (`@fastify/jwt` `expiresIn: '12h'`, [검증됨] `server/src/routes/auth.ts`)
- refresh token 미구현 — 만료 시 운영자가 재로그인
- 의제: refresh + idle timeout 분리

---

## 2. CORS_ORIGINS — 다중 환경 패턴

### 2.1 동작

`server/src/index.ts` `buildCorsOriginChecker()` 가 `CORS_ORIGINS` 를 쉼표로 split → allowlist. origin 없는 요청(서버간/curl)은 통과, allowlist 외는 거부.

### 2.2 환경별 권장 설정

```bash
# 개발 (로컬)
CORS_ORIGINS=http://localhost:3002

# 스테이징
CORS_ORIGINS=https://ops-staging.mongpet.com

# 프로덕션 (단일 호스트 reverse proxy 권장)
CORS_ORIGINS=https://ops.mongpet.com

# 프로덕션 (다중 채널 — 예: 운영 콘솔 + 모바일 웹)
CORS_ORIGINS=https://ops.mongpet.com,https://m.mongpet.com
```

### 2.3 dev/staging/prod 혼용 금지

운영 BE 에 dev origin(`localhost:3002`)을 포함하면 **localhost 에서 운영 데이터 접근 가능**. 절대 금지.

각 환경은 BE 인스턴스를 분리하고, 각자의 `CORS_ORIGINS` 가 자기 환경의 FE origin 만 가지도록 한다.

### 2.4 동적 origin (preview/PR)

PR 별 preview URL(`https://pr-123.preview.mongpet.com`)이 필요하면:
- **권장 (안전)**: 와일드카드 대신 PR 배포 시 env 갱신 + BE 재기동
- **비권장**: 정규식 origin checker — `Origin: null` 또는 임의 origin 위조 공격 표면 확대

### 2.5 트러블슈팅

| 증상 | 원인 | 해결 |
|---|---|---|
| FE → BE 모든 요청에 `No 'Access-Control-Allow-Origin' header` | `CORS_ORIGINS` 누락 또는 오타 | env 갱신 후 BE 재기동. 정확한 protocol + host + port 일치 |
| preflight OPTIONS 만 실패 | `@fastify/cors` 가 origin 거부 → preflight 응답에 ACAO 없음 | 위와 동일 |
| 쿠키 전송 실패 | credentials 설정 누락 | 본 라운드 토큰은 Bearer + localStorage. 쿠키 미사용 |

---

## 3. HSTS (HTTP Strict Transport Security)

### 3.1 현재 설정

`server/src/index.ts` 의 `@fastify/helmet` 옵션:

```
production: hsts = {
  maxAge: 15552000,           // 180일 (초)
  includeSubDomains: true,
  preload: false              // ⚠️ 의도적 false — 본 §3.3 참조
}
dev/test: hsts = false        // localhost HTTPS 미적용 환경 회피
```

[검증됨] checkpoint.md SEC-06 라인.

### 3.2 작동 원리

1. 첫 HTTPS 응답에 `Strict-Transport-Security: max-age=15552000; includeSubDomains` 헤더가 포함됨
2. 브라우저가 이 정책을 **180일간 캐시** — 해당 기간 동안 `http://ops.mongpet.com` 입력해도 자동으로 HTTPS 로 업그레이드
3. `includeSubDomains` 로 `*.mongpet.com` 모든 서브도메인에 적용

### 3.3 preload 등록 — **비가역 경고**

`preload: true` + https://hstspreload.org/ 에 등록하면:
- Chrome / Firefox / Safari / Edge 의 **빌트인 HSTS preload 리스트**에 추가됨
- 사용자가 한 번도 방문하지 않아도 처음부터 HTTPS 강제
- **제거 신청 후에도 브라우저 빌트인 리스트 반영까지 수개월~수년 소요** — 실질 비가역

> ⚠️ **MongPet CIG OS 권장**: production 안정 **6개월 이상** 운영 + 모든 서브도메인 HTTPS 정합 확인 후에만 등록 의제 검토. **MVP 단계에서 preload 등록 금지.**

### 3.4 preload 등록 사전 체크리스트 (등록 시점 도달 시)

[hstspreload.org](https://hstspreload.org) 요구사항:

- [ ] 도메인이 HTTPS 로만 응답 (HTTP 80 → 301 redirect 필수)
- [ ] 모든 서브도메인 (`*.mongpet.com`) HTTPS 정합
- [ ] `Strict-Transport-Security` 헤더에 **`max-age >= 31536000`** (1년 이상) 명시
- [ ] `includeSubDomains` 포함
- [ ] `preload` 디렉티브 포함
- [ ] 리다이렉트 체인의 모든 hop 이 HSTS 헤더 보유

설정 변경:

```
hsts = {
  maxAge: 31536000,            // 1년 (preload 요구 최소)
  includeSubDomains: true,
  preload: true                // hstspreload.org 등록 직전에만
}
```

### 3.5 preload 해제 시 영향

`preload: false` 로 설정해도, 이미 빌트인 리스트에 등록된 도메인의 브라우저는 여전히 강제 HTTPS. 해제는 https://hstspreload.org/removal/ 에서 신청 + 브라우저 릴리즈 사이클(보통 12주~12개월).

**→ MongPet 의 운영 정책: HSTS preload 등록은 production 안정 6개월+ 후 의제로 별도 라운드 검토.**

---

## 4. 점검 명령

### 4.1 JWT_SECRET 길이 검증

```bash
# 운영 인스턴스 env 에서 (secrets store 출력)
node -e "console.log(process.env.JWT_SECRET?.length ?? 'undefined')"
# 기대: 64 (32-byte hex)
```

### 4.2 CORS 응답 검증

```bash
# 1) 허용 origin
curl -i -H "Origin: https://ops.mongpet.com" https://api.mongpet.net/health
# 기대: Access-Control-Allow-Origin: https://ops.mongpet.com

# 2) 비허용 origin
curl -i -H "Origin: https://evil.example.com" https://api.mongpet.net/health
# 기대: Access-Control-Allow-Origin 헤더 없음
```

### 4.3 HSTS 헤더 검증

```bash
curl -i https://api.mongpet.net/health | grep -i strict-transport-security
# 기대: strict-transport-security: max-age=15552000; includeSubDomains
```

### 4.4 TLS 등급 (외부 도구)

- https://www.ssllabs.com/ssltest/ — A+ 등급 목표
- https://securityheaders.com/ — A 이상 목표

---

## 5. 변경 이력

본 가이드 변경은 [`../CHANGELOG.md`](../CHANGELOG.md) `Docs` 또는 `Security` 섹션에 동시 기록.
