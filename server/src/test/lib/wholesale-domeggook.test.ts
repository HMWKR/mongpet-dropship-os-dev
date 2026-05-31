/**
 * DomeggookAdapter 단위 테스트 — R29 Phase 2.7.9 (송민호 be-api-developer, 2026-05-25).
 *
 * 본 테스트 = fetch mock 기반 매핑 검증. 실 도매꾹 outbound 호출 0건 (CI 안전).
 * 실 sandbox 호출 검증 = `scripts/verify-wholesale-live.ts` (사용자 발급 .env 영속 후 별 실행).
 *
 * 검증 영역:
 *   - search() — getItemList 응답 → WholesaleRawProduct[] 매핑
 *   - getProduct() — getItemView 응답 → WholesaleRawProduct (basis/price/desc/thumb/seller/detail/category)
 *   - 권리 매핑 (18 lock #4): desc.license.usable → CLEAR/UNCLEAR/UNKNOWN
 *   - 수량별차등 가격 파싱: "1+3800|20+3500" → 3800
 *   - URL 빌더: market=supply, ver=4.1/4.5, om=json, aid={key}
 *   - HTTP 4xx 즉시 throw + 404 → null
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { pino } from 'pino';
import type { FastifyBaseLogger } from 'fastify';
import { DomeggookAdapter } from '../../lib/wholesale/domeggook.js';
import type { AdapterCredentials } from '../../lib/wholesale/types.js';

const log: FastifyBaseLogger = pino({ level: 'silent' }) as unknown as FastifyBaseLogger;

const credentials: AdapterCredentials = {
  platform: 'DOMEGGOOK',
  apiKey: 'TEST_API_KEY_dummy_123',
  baseUrl: 'https://domeggook.com/ssl/api/',
  authType: 'query',
  rateLimit: 60,
};

function mockJsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

describe('DomeggookAdapter — 인스턴스화 + URL 빌더', () => {
  it('apiKey 누락 → throw', () => {
    expect(() => new DomeggookAdapter({ ...credentials, apiKey: undefined }, log)).toThrow(
      /apiKey 누락/,
    );
  });

  it('search() URL = ver=4.1 + mode=getItemList + market=supply + aid={key} + om=json', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          header: { numberOfItems: 0 },
          list: { item: [] },
        },
      }),
    );

    const a = new DomeggookAdapter(credentials, log);
    await a.search({ keyword: '강아지옷' });

    const call = fetchSpy.mock.calls[0][0] as string;
    expect(call).toContain('https://domeggook.com/ssl/api/');
    expect(call).toContain('ver=4.1');
    expect(call).toContain('mode=getItemList');
    expect(call).toContain('market=supply');
    expect(call).toContain('aid=TEST_API_KEY_dummy_123');
    expect(call).toContain('om=json');
    expect(call).toContain('kw=%EA%B0%95%EC%95%84%EC%A7%80%EC%98%B7'); // URL encoded '강아지옷'
    expect(call).toContain('so=se'); // keyword 있음 → 정확도 정렬

    fetchSpy.mockRestore();
  });

  it('search() keyword 없음 → so=rd (랭킹 정렬)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({ domeggook: { header: {}, list: { item: [] } } }),
    );

    const a = new DomeggookAdapter(credentials, log);
    await a.search({});

    const call = fetchSpy.mock.calls[0][0] as string;
    expect(call).toContain('so=rd');
    expect(call).not.toContain('kw=');

    fetchSpy.mockRestore();
  });

  it('getProduct() URL = ver=4.5 + mode=getItemView + no={id}', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '12345', title: '테스트 상품' },
          price: { supply: 5000 },
          thumb: { original: 'https://img.example.com/o.jpg' },
        },
      }),
    );

    const a = new DomeggookAdapter(credentials, log);
    await a.getProduct('12345');

    const call = fetchSpy.mock.calls[0][0] as string;
    expect(call).toContain('ver=4.5');
    expect(call).toContain('mode=getItemView');
    expect(call).toContain('no=12345');

    fetchSpy.mockRestore();
  });
});

describe('DomeggookAdapter.search() — 응답 매핑', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      mockJsonResponse({
        domeggook: {
          header: { numberOfItems: 2 },
          list: {
            item: [
              {
                no: 1001,
                title: '강아지 후드 티셔츠',
                price: 3800,
                thumb: 'https://img.example.com/1001.jpg',
                deli: { who: 'B', fee: '2500' },
              },
              {
                no: 1002,
                title: '강아지 패딩 점퍼',
                price: 12000,
                thumb: 'https://img.example.com/1002.jpg',
                deli: { who: 'S' }, // 무료배송
              },
            ],
          },
        },
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('item[] → WholesaleRawProduct[] 매핑 (platform/sourceProductId/title/price/thumb)', async () => {
    const a = new DomeggookAdapter(credentials, log);
    const results = await a.search({ keyword: '강아지' });

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      platform: 'DOMEGGOOK',
      sourceProductId: '1001',
      sourceSkuCode: 'DG-1001',
      title: '강아지 후드 티셔츠',
      supplyPrice: 3800,
      shippingFee: 2500,
      mainImageUrl: 'https://img.example.com/1001.jpg',
      imageRightsStatus: 'UNKNOWN', // list 응답 = 권리 메타 부재
    });
    expect(results[1].shippingFee).toBe(0); // who=S = 무료배송
  });

  it('sourceUrl 자동 생성 = domeggook.com 상세 페이지', async () => {
    const a = new DomeggookAdapter(credentials, log);
    const results = await a.search({});
    expect(results[0].sourceUrl).toBe(
      'https://domeggook.com/main/product/product.php?no=1001',
    );
  });
});

describe('DomeggookAdapter.search() — R-HBA exact-N 내부 페이지네이션', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** no=startNo..startNo+count-1 의 list item count 개 생성. */
  function mockItems(startNo: number, count: number): unknown[] {
    return Array.from({ length: count }, (_, i) => ({
      no: startNo + i,
      title: `상품 ${startNo + i}`,
      price: 1000 + i,
      thumb: `https://img.example.com/${startNo + i}.jpg`,
      deli: { who: 'B', fee: '2500' },
    }));
  }

  it('limit>200 → pg 증가로 다중 페이지 누적 + 정확히 limit 만큼 slice', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        mockJsonResponse({ domeggook: { header: { numberOfPages: 2 }, list: { item: mockItems(1, 200) } } }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({ domeggook: { header: { numberOfPages: 2 }, list: { item: mockItems(201, 60) } } }),
      );

    const a = new DomeggookAdapter(credentials, log);
    const results = await a.search({ keyword: '강아지', limit: 250 });

    expect(results).toHaveLength(250); // 200 + 50 (260 누적 후 slice)
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    // 1페이지엔 pg 없음(default 1), 2페이지엔 pg=2.
    expect(fetchSpy.mock.calls[0]![0] as string).not.toContain('pg=');
    expect(fetchSpy.mock.calls[1]![0] as string).toContain('pg=2');
    // sz 는 매 페이지 200(DOMEGGOOK_PAGE_SIZE).
    expect(fetchSpy.mock.calls[0]![0] as string).toContain('sz=200');
  });

  it('pg 무시(동일 페이지 반복) → 신규 0건 감지 후 종료 (무한루프/중복 차단)', async () => {
    // 매 호출 동일 200건 반환 — pg 파라미터가 무시되는 최악 케이스 시뮬.
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(
          mockJsonResponse({ domeggook: { header: { numberOfPages: 5 }, list: { item: mockItems(1, 200) } } }),
        ),
      );

    const a = new DomeggookAdapter(credentials, log);
    const results = await a.search({ keyword: '강아지', limit: 250 });

    // 페이지1=200 신규 → 페이지2=동일(신규 0) → 종료. 중복 0, 무한루프 0.
    expect(results).toHaveLength(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('limit<=200 → 단일 페이지 (페이지네이션 미발동, 기존 동작)', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        mockJsonResponse({ domeggook: { header: { numberOfPages: 1 }, list: { item: mockItems(1, 30) } } }),
      );

    const a = new DomeggookAdapter(credentials, log);
    const results = await a.search({ keyword: '강아지', limit: 50 });

    expect(results).toHaveLength(30); // 30건만 존재 (< limit 50)
    expect(fetchSpy).toHaveBeenCalledTimes(1); // 30 < 200 → 단일 페이지 종료
  });
});

describe('DomeggookAdapter.getProduct() — 권리 매핑 (18 lock #4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('desc.license.usable=true → imageRightsStatus=CLEAR', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '5001', title: '권리 명확 상품' },
          price: { supply: 5000 },
          thumb: { original: 'https://img/5001.jpg' },
          desc: { license: { usable: true } },
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('5001');
    expect(p?.imageRightsStatus).toBe('CLEAR');
  });

  it('desc.license.usable=false → imageRightsStatus=UNCLEAR', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '5002' },
          price: { supply: 3000 },
          thumb: { original: 'https://img/5002.jpg' },
          desc: { license: { usable: false } },
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('5002');
    expect(p?.imageRightsStatus).toBe('UNCLEAR');
  });

  it('desc.license 부재 → imageRightsStatus=UNKNOWN (fail-safe 광고 차단)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '5003' },
          price: { supply: 7000 },
          thumb: { original: 'https://img/5003.jpg' },
          // desc 자체 부재
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('5003');
    expect(p?.imageRightsStatus).toBe('UNKNOWN');
  });
});

describe('DomeggookAdapter.getProduct() — 수량별차등 가격 + 메타 매핑', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('price.supply="1+3800|20+3500|50+3300" → supplyPrice=3800 (첫 단위)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '6001' },
          price: { supply: '1+3800|20+3500|50+3300' },
          thumb: { original: 'https://img/6001.jpg' },
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('6001');
    expect(p?.supplyPrice).toBe(3800);
  });

  it('price.supply=number → 그대로 supplyPrice', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '6002' },
          price: { supply: 9500 },
          thumb: { original: 'https://img/6002.jpg' },
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('6002');
    expect(p?.supplyPrice).toBe(9500);
  });

  it('detail/seller/category 매핑 — categoryPath + supplierLocation + kcNumber', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '7001', title: '복합 메타 상품' },
          price: { supply: 8000 },
          thumb: { original: 'https://img/7001.jpg' },
          desc: { license: { usable: true } },
          detail: {
            manufacturer: 'PetCo',
            country: '대한민국',
            itemCustomCode: 'CUSTOM-001',
            safetyCert: { no: 'KC-12345' },
          },
          seller: {
            good: true,
            score: { avg: 90 }, // / 20 * 10 = 45, /10 = 4.5
            company: { name: '판매자A', addr: '경기도 안양시' },
          },
          category: {
            parents: { elem: [{ name: '반려동물' }, { name: '의류' }] },
            current: { name: '강아지옷' },
          },
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('7001');

    expect(p?.sourceSkuCode).toBe('CUSTOM-001');
    expect(p?.manufacturer).toBe('PetCo');
    expect(p?.countryOfOrigin).toBe('대한민국');
    expect(p?.kcNumber).toBe('KC-12345');
    expect(p?.supplierLocation).toBe('경기도 안양시');
    expect(p?.supplierVerified).toBe(true);
    expect(p?.supplierRating).toBe(4.5);
    expect(p?.categoryPath).toEqual(['반려동물', '의류', '강아지옷']);
  });
});

describe('DomeggookAdapter — HTTP error 처리', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('search() HTTP 401 → throw (4xx 즉시, retry 0)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' }),
    );
    const a = new DomeggookAdapter(credentials, log);
    await expect(a.search({})).rejects.toThrow(/HTTP 401/);
  });

  it('getProduct() HTTP 404 → null (상품 없음)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Not Found', { status: 404 }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('99999');
    expect(p).toBeNull();
  });

  it('getProduct() basis 부재 → null', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({ domeggook: { price: { supply: 1000 } } }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('88888');
    expect(p).toBeNull();
  });
});

describe('DomeggookAdapter — selectOpt 파싱 (옵션 cartesian)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('color × size cartesian product', async () => {
    const selectOpt = JSON.stringify({
      opt: [
        { id: 1, name: '색상', val: ['빨강', '파랑'] },
        { id: 2, name: '사이즈', val: ['S', 'M', 'L'] },
      ],
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '8001' },
          price: { supply: 5000 },
          thumb: { original: 'https://img/8001.jpg' },
          selectOpt,
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('8001');
    expect(p?.options).toHaveLength(6); // 2 colors × 3 sizes
    expect(p?.options).toContainEqual({
      color: '빨강',
      size: 'S',
      supplyPrice: 5000,
      stock: 0,
    });
  });

  it('selectOpt 빈 문자열 → options=[]', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '8002' },
          price: { supply: 5000 },
          thumb: { original: 'https://img/8002.jpg' },
          selectOpt: '',
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('8002');
    expect(p?.options).toEqual([]);
  });

  it('selectOpt malformed JSON → options=[] (catch)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockJsonResponse({
        domeggook: {
          basis: { no: '8003' },
          price: { supply: 5000 },
          thumb: { original: 'https://img/8003.jpg' },
          selectOpt: '{invalid json',
        },
      }),
    );
    const a = new DomeggookAdapter(credentials, log);
    const p = await a.getProduct('8003');
    expect(p?.options).toEqual([]);
  });
});
