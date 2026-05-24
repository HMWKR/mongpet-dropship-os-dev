/**
 * petshop Mock 서버 manual run — 개발자가 dev 시 curl/Postman 으로 Connector 동작을
 * 점검할 때 사용. 별도 포트(기본 4099) 로 띄워 production petshop 4000 과 충돌 회피.
 *
 * 사용:
 *   $ MONGPET_TOKEN=dev-token MONGPET_HMAC_SECRET=dev-secret \
 *     npx tsx server/src/test/petshop-mock/run.ts
 *
 * 이후 CIG OS BE 를 같은 토큰/시크릿 + MONGPET_BASE_URL=http://localhost:4099 로 띄우면
 * dry-run/create-draft 가 성공한다.
 *
 * 주의: 이 mock 은 **테스트 전용**. 실제 petshop production 과 동일 응답을 보장하지 않는다.
 *      운영 정합 검증은 실제 petshop 4000 + 발급 토큰으로만 가능.
 */
import { startPetshopMockStandalone } from './index.js';

const port = Number(process.env.PETSHOP_MOCK_PORT ?? 4099);
const hmacSecret = process.env.MONGPET_HMAC_SECRET ?? 'dev-hmac-secret-change-me';
const bearerToken = process.env.MONGPET_TOKEN ?? 'dev-bearer-token-change-me';

startPetshopMockStandalone({ port, hmacSecret, bearerToken })
  .then((app) => {
    app.log.info(`petshop mock listening on http://127.0.0.1:${port}`);
    app.log.info(`  POST /api/admin/import/product-drafts/dry-run`);
    app.log.info(`  POST /api/admin/import/product-drafts`);
  })
  .catch((err) => {
    // eslint-disable-next-line no-console -- CLI 부팅 실패 출력(logger 미가용)
    console.error('petshop mock 기동 실패:', err);
    process.exit(1);
  });
