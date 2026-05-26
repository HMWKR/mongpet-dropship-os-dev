'use client';

/**
 * 좌측 네비게이션 — 도메인 그룹(워크플로우 / AI-Spy / 콘텐츠 / 데이터 / 운영 / 관리) 기반.
 *
 * 그룹화 근거 (R25-2 — 김하은, 2026-05-24 정하린 의제 정합):
 *  - 단순 평탄 리스트로 두면 15+ 항목 인지 부담(Miller's 7±2) 초과 + 권한 분리 시각 단절 우려.
 *  - 6개 그룹: ① 워크플로우(소싱→후보→Connector) ② AI/Spy 도구(권리/Ads/이미지/Hand-Picked)
 *    ③ 콘텐츠(Creative/가이드/실험/승인/발행) ④ 데이터/분석(KPI) ⑤ 운영(성과/알림/UGC)
 *    ⑥ 관리(채널/비용/감사 — 전부 APPROVER 가시).
 *  - 그룹 헤더는 sr-only 가 아닌 시각 라벨(연한 회색 caps) — 운영자가 시각적 카테고리 인지에 도움.
 *  - 대시보드는 그룹 외부 단독(시작점).
 *  - 관리 그룹은 전부 APPROVER 가드 — 그룹이 통째로 visible 분기 → me 미로딩 시 헤더 자체 숨김.
 *
 * R25-2 변경 (2026-05-24, 김하은):
 *  - /groups 후보 그룹 placeholder 제거 — R17-1 안내 페이지만 있었고 실 구현은 R18+ backlog.
 *    사용자 명시(R25-2 task) "현재 placeholder 만 있어 혼란 → 제거". 도래 시 사이드바 재추가.
 *  - 워크플로우 그룹 내부 순서: 소싱 → 소싱 요청 → 후보 → **Winning 큐 (4번째 승격)** → 도매 디렉토리 → Connector.
 *    Winning 큐를 후보 직후로 승격 — 운영자 일일 검수 흐름 "후보 검토 → Winning 우선 큐레이션"
 *    자연 인지. 도매 디렉토리는 워크플로우 진입 보조라 4 → 5번 위치 유지 (소싱과 페어).
 *  - 모바일 accordion — md 미만에서 그룹 헤더가 toggle 버튼으로 작동. **default expanded** —
 *    첫 진입 시 모든 그룹 펼침으로 발견성 ↑, 운영자가 collapse 한 그룹만 collapsed 영속.
 *    localStorage 영속 (`mongpet-sidebar-collapsed-groups`) — 새로고침/재방문 시 사용자 선호 보존.
 *    저장 값: `{ [heading]: false }` 만 영속 (true 는 default 라 저장 불요 — 키 무 ⇔ true 동치).
 *  - 데스크톱(md+) 에서는 accordion 비활성 — 항상 expanded (기존 회귀 0, mobile-drawer.spec 통과).
 *
 * role 가드:
 *  - 일반 항목은 전 사용자 노출(접근 가드는 페이지 컴포넌트가 책임).
 *  - `requireRoles` 가 명시된 항목은 me.role 매칭 시만 노출.
 *  - 그룹 내 모든 항목이 숨김이면 그룹 헤더도 숨김(빈 그룹 노출 방지).
 *
 * R19-4 — query string 차원 활성화: /ads-spy?handPicked=true 같이 같은 라우트의 다른 쿼리 변형은
 *   `usePathname()` 만으로 구분 불가. `useSearchParams()` 도 함께 사용하여 query 매칭.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  Search,
  ListChecks,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  Send,
  Megaphone,
  TrendingUp,
  BookMarked,
  ScrollText,
  Beaker,
  Bell,
  FileSignature,
  Cable,
  DollarSign,
  Radar,
  ImageIcon,
  ClipboardList,
  BarChart3,
  Trophy,
  Star,
  Building2,
  ChevronDown,
  Ruler,
  type LucideIcon,
} from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { hasRole } from '@/lib/auth';
import type { UserRole } from '@/types';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** 명시 시 해당 role 들만 노출. */
  requireRoles?: UserRole[];
}

interface NavGroup {
  /** 그룹 헤더(시각 라벨). 미설정 시 단독 항목(대시보드 등). */
  heading?: string;
  items: NavItem[];
}

const APPROVER: UserRole[] = ['OWNER', 'ADMIN'];

/**
 * 모바일 accordion 상태 영속 key — localStorage.
 * 값: JSON `{ [heading]: boolean }` (true=expanded, false=collapsed).
 * **미저장 그룹은 default expanded** — 첫 진입 시 발견성 우위.
 * 운영자가 명시적으로 collapse 한 그룹만 `false` 로 영속 (다음 방문 시 collapsed 유지).
 */
const SIDEBAR_ACCORDION_KEY = 'mongpet-sidebar-collapsed-groups';

const GROUPS: NavGroup[] = [
  {
    items: [{ href: '/', label: '대시보드', icon: LayoutDashboard }],
  },
  {
    heading: '워크플로우',
    items: [
      { href: '/sourcing', label: '소싱', icon: Search },
      // R14 NEW-1 (R15-1) — Custom Sourcing Request 진입점.
      // 도매에 없는 신상품을 파트너에 직접 요청 (CJ Dropshipping/AutoDS 벤치마크).
      // 전체 권한 가시 (작성은 OPERATOR+, 채택/거절은 APPROVER만 — 페이지 내부 가드).
      { href: '/sourcing-requests', label: '소싱 요청', icon: ClipboardList },
      { href: '/candidates', label: '소싱 후보', icon: ListChecks },
      // R17-1 (R16-3 BE 한서윤) — Winning Products 큐
      // 매일 아침 운영자가 "오늘 Winning" 우선 검수. AI 성공 점수 80+ + 신상/틈새 + 권리 CLEAR.
      // R25-2 (2026-05-24, 김하은) — 후보 직후로 승격 (5 → 4번째). 검수 흐름 "후보 → Winning 우선" 정합.
      // Z-23 fix (2026-05-26) — D-Z-CIG-008 영어+한국어 mix 해소. 'Winning 큐' → '위닝 큐'.
      { href: '/candidates/winning', label: '위닝 큐', icon: Trophy },
      // R21-3 (R19-3 P2 송민호 BE 정합) — 도매 디렉토리 (gap-analysis R12 / 김나현 후속).
      // 셀러나우 벤치마크 800+ 도매 사이트 archive. OWNER 만 신규 추가.
      { href: '/wholesale-directory', label: '도매 디렉토리', icon: Building2 },
      // CR-fix S1-3 (frontend-review 2026-05-26, 신예진 UX리드):
      //   사이즈 매핑은 소싱 자산 (도매 응답 자동 매핑 → candidate sizeChart).
      //   기존 운영 그룹(성과/알림/UGC) 보다 워크플로우 그룹 (소싱·후보·도매 디렉토리 옆) IA 정합.
      //   운영자 일일 흐름 = 소싱 → 후보 검수 → 매핑 보강 → Connector 발행. 그룹 내 위치도 직관.
      { href: '/supplier-size-mappings', label: '사이즈 매핑', icon: Ruler },
      // Z-23 fix (2026-05-26) — 'Connector' → 'MongPet 연결' (브랜드명 + 한국어).
      { href: '/connector', label: 'MongPet 연결', icon: Send },
    ],
  },
  {
    // R14 NEW-3/NEW-7 + R12 P1-9 + R19-4 NEW-2 — AI/Spy 도구 모음 (김하은).
    //
    // 항목 순서 (R19-4 정리):
    //   1. 권리 검수 큐 (APPROVER 만) — 운영 우선 액션 (사용자 검수 흐름 시작).
    //   2. Ads Spy                    — 광고 큐 (OPERATOR+).
    //   3. 이미지 검색                — 유사 상품 / cross-platform 매칭 (OPERATOR+).
    //   4. Hand-Picked (R19-4 NEW-2) — Winning + AdScore 90+ 큐레이션 (OPERATOR+).
    //
    // 권한 등급 분기:
    //   - 권리 검수 큐  : APPROVER 만 (사이드바 + 페이지 + BE 3중 가드)
    //   - 나머지 3종    : OPERATOR 이상 (페이지 컴포넌트에서 가드)
    heading: 'AI / Spy 도구',
    items: [
      // R12 P1-9 — 권리 검수 큐 (APPROVER 만 가시, 18 lock #4 정합)
      {
        href: '/rights-review',
        label: '권리 검수 큐',
        icon: ShieldAlert,
        requireRoles: APPROVER,
      },
      // Z-23 fix (2026-05-26) — 'Ads Spy' → '광고 인사이트'.
      { href: '/ads-spy', label: '광고 인사이트', icon: Radar },
      { href: '/image-search', label: '이미지 검색', icon: ImageIcon },
      // R19-4 NEW-2 (김하은) — Hand-Picked 큐 — AdScore 90+ + isNewEntry 광고 큐레이션.
      // /ads-spy?handPicked=true 단일 라우트 query 분기 (별 페이지 회피, 컨텍스트 공유).
      // Z-23 fix (2026-05-26) — 'Hand-Picked' → '엄선 큐'.
      { href: '/ads-spy?handPicked=true', label: '엄선 큐', icon: Star },
    ],
  },
  {
    heading: '콘텐츠',
    items: [
      // Z-23 fix (2026-05-26) — 'Creative' → '콘텐츠 제작'.
      { href: '/creative', label: '콘텐츠 제작', icon: Sparkles },
      { href: '/brand-guides', label: '브랜드 가이드', icon: BookMarked },
      { href: '/creative-experiments', label: 'A/B 실험', icon: Beaker },
      { href: '/approval', label: '승인 대기', icon: ShieldCheck },
      { href: '/posts', label: '발행', icon: Megaphone },
    ],
  },
  {
    // R16-1 — 데이터/분석 그룹 신설 (김하은). KPI 대시보드 + 향후 카테고리 ROAS 등.
    // VIEWER 도 진입 — 분석 화면은 읽기 허용 (kpi-dashboard.md §5-4). 결정 액션은 별도 라우트.
    heading: '데이터 / 분석',
    items: [
      { href: '/analytics', label: 'KPI 대시보드', icon: BarChart3 },
    ],
  },
  {
    heading: '운영',
    items: [
      { href: '/performance', label: '성과', icon: TrendingUp },
      { href: '/notification-rules', label: '알림 규칙', icon: Bell },
      { href: '/ugc-consents', label: 'UGC 동의', icon: FileSignature },
      // CR-fix S1-3 — 사이즈 매핑은 워크플로우 그룹으로 이동 (소싱 자산).
    ],
  },
  {
    heading: '관리',
    items: [
      // 관리 그룹은 전부 APPROVER 만 — 자격증명·비용·감사 메타데이터 등 민감 자산.
      { href: '/channel-accounts', label: '채널 계정', icon: Cable, requireRoles: APPROVER },
      { href: '/cost-logs', label: '비용 로그', icon: DollarSign, requireRoles: APPROVER },
      { href: '/audit-logs', label: '감사 로그', icon: ScrollText, requireRoles: APPROVER },
    ],
  },
];

/**
 * 활성 항목 판정 — pathname + query string 매칭.
 *
 * - href 가 query 미포함 (예: '/ads-spy'): pathname 일치 또는 하위 path. **단** 현재 활성 query
 *   (예: ?handPicked=true) 가 다른 항목에 명시되어 있다면 그 항목이 우선 (false 환원) — 같은
 *   pathname 의 두 항목이 동시에 active 되는 시각 충돌 회피.
 * - href 에 query 포함 (예: '/ads-spy?handPicked=true'): pathname + query 두 토큰 모두 일치.
 */
function isActive(pathname: string, currentQuery: string, href: string, allHrefs: string[]): boolean {
  if (href === '/') return pathname === '/';

  const [hrefPath, hrefQuery] = href.split('?');
  const pathMatch = pathname === hrefPath || pathname.startsWith(`${hrefPath}/`);
  if (!pathMatch) return false;

  // query-bearing href: query 명시 매칭
  if (hrefQuery !== undefined) {
    return currentQuery === hrefQuery;
  }

  // query 미포함 href: 같은 pathname 의 다른 query-bearing href 가 우선 활성이면 본 항목 비활성.
  const otherQueryHrefMatches = allHrefs.some((other) => {
    if (other === href) return false;
    const [otherPath, otherQuery] = other.split('?');
    return otherPath === hrefPath && otherQuery !== undefined && currentQuery === otherQuery;
  });
  if (otherQueryHrefMatches) return false;

  return true;
}

/**
 * accordion 영속 상태 읽기 — localStorage. SSR 단계에서는 빈 객체 반환 (hydration 안전).
 * 잘못된 JSON 은 silent fallback (try/catch) — 사용자 콘솔 외부 조작 내성.
 */
// CR-fix W6-3 (frontend-review 2026-05-26, 조현우) — prototype pollution 차단.
//   `JSON.parse` 결과를 그대로 `as Record` 캐스팅 시 `__proto__` / `constructor` 키가 prototype 오염 표면.
//   현재 사용처는 단순 boolean lookup 이라 실 익스플로잇 0건이나, 향후 spread/Object.assign 변경 시 회귀 위험.
//   `Object.create(null)` + boolean 키만 화이트리스트 → defense-in-depth.
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function readAccordionState(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SIDEBAR_ACCORDION_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    // prototype-less object 로 시작 + boolean 키만 허용 + proto 키 화이트리스트 거부.
    const result: Record<string, boolean> = Object.create(null);
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'boolean' && !PROTO_KEYS.has(k)) {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeAccordionState(state: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIDEBAR_ACCORDION_KEY, JSON.stringify(state));
  } catch {
    // QuotaExceededError / 시크릿 모드 일부 환경 — silent fallback (UI 동작은 메모리 상태로 유지).
  }
}

export function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // 현재 query string (URLSearchParams 정규화 — 키 순서 무관 매칭)
  const currentQuery = searchParams.toString();
  const { data: me } = useMe();

  // 모바일 accordion 상태 — mount 후 localStorage 에서 hydrate (SSR 안전).
  // mount 전에는 빈 객체 → 모든 그룹 default(collapsed). 데스크톱은 CSS 로 강제 expanded 라 영향 0.
  const [accordionState, setAccordionState] = useState<Record<string, boolean>>({});
  const [mounted, setMounted] = useState(false);
  // CR-fix W3-5 (윤지아) — 데스크톱(md+)에서는 button → div 분기 렌더 (aria-expanded 의미 충돌 차단).
  //   matchMedia 로 isMobile 감지. SSR 단계는 false (서버 렌더 안정) — mount 후 갱신.
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    setMounted(true);
    setAccordionState(readAccordionState());
    // CR-fix W3-5 (윤지아) — Tailwind md breakpoint(768px) 와 정합. matchMedia 영속 구독.
    const mq = window.matchMedia('(max-width: 767px)');
    setIsMobile(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const toggleGroup = (heading: string) => {
    setAccordionState((prev) => {
      // default expanded — 미저장 시 true, 사용자가 explicit collapse 하면 false.
      const currentExpanded = prev[heading] ?? true;
      const next = { ...prev, [heading]: !currentExpanded };
      writeAccordionState(next);
      return next;
    });
  };

  // 그룹별로 visible items 계산. 빈 그룹은 헤더도 숨김.
  const visibleGroups = useMemo(
    () =>
      GROUPS.map((group) => {
        const items = group.items.filter((item) => {
          if (!item.requireRoles) return true;
          // me 로딩 중에는 가드 항목 일시 숨김(false positive 노출 회피).
          return hasRole(me?.role, item.requireRoles);
        });
        return { heading: group.heading, items };
      }).filter((g) => g.items.length > 0),
    [me?.role],
  );

  // 모든 가시 href — isActive 의 query 차원 비교에 필요 (같은 pathname 의 두 항목 동시 활성 회피).
  const allHrefs = useMemo(
    () => visibleGroups.flatMap((g) => g.items.map((i) => i.href)),
    [visibleGroups],
  );

  return (
    <nav aria-label="주 메뉴" className="flex h-full flex-col gap-1 p-3">
      <div className="px-2 py-3">
        <p className="text-sm font-bold text-primary dark:text-primary-300">MongPet CIG OS</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">운영자 콘솔</p>
      </div>
      {visibleGroups.map((group, idx) => {
        // 그룹 헤더가 없는 단독 항목(대시보드) — accordion 비대상, 항상 노출.
        if (!group.heading) {
          return (
            <div key={`__solo-${idx}`} className="flex flex-col gap-1">
              {group.items.map((item) => {
                const active = isActive(pathname, currentQuery, item.href, allHrefs);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                      active
                        ? 'bg-primary-50 font-medium text-primary dark:bg-primary-800/40 dark:text-primary-100'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          );
        }

        const heading = group.heading;
        // 모바일 expanded 판정:
        //  - mount 전 (SSR + 첫 paint): default expanded — server HTML 과 client 첫 렌더 동일 (hydration 안전).
        //  - mount 후: localStorage `accordionState[heading]` 우선. 미저장 시 default true(expanded).
        // 데스크톱(md+) 은 CSS `md:flex` 로 항상 노출 — accordion 무관.
        const userExpanded = accordionState[heading] ?? true;
        // 그룹 안 활성 항목이 있으면 자동 expanded 강제 (사용자 컨텍스트 보존, mount 후만 적용).
        const hasActiveItem =
          mounted && group.items.some((it) => isActive(pathname, currentQuery, it.href, allHrefs));
        // 첫 paint 안전: mounted=false 시점에는 항상 expanded (SSR HTML 정합).
        const mobileExpanded = !mounted || userExpanded || hasActiveItem;
        const panelId = `sidebar-group-${idx}`;

        return (
          <div key={heading} className="flex flex-col gap-1">
            {/*
              CR-fix W3-5 (윤지아) — 데스크톱(md+)에서는 button 자체를 미렌더 → 정적 라벨(div).
                모바일에서는 button + aria-expanded (의미 보존).
                기존: 단일 button + `md:pointer-events-none` → 데스크톱 SR이 button 으로 인식하지만 무반응 충돌.
                변경: isMobile 분기로 button vs heading div 명시 — 두 환경에서 SR 의미 일치.
              CR-fix S3-1 (윤지아) — text-[10px] (10px) → text-xs (12px) AA 가독성 보강.
              CR-fix S3-2 (윤지아) — text-slate-600 (7.32:1) 유지 (이미 적용됨).
            */}
            {isMobile ? (
              <button
                type="button"
                onClick={() => toggleGroup(heading)}
                aria-expanded={mobileExpanded}
                aria-controls={panelId}
                className="mt-3 flex min-h-11 w-full items-center justify-between rounded-md px-3 pb-1 text-left text-xs font-semibold uppercase tracking-wider text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <span>{heading}</span>
                <ChevronDown
                  aria-hidden
                  className={`h-3 w-3 shrink-0 text-slate-500 transition-transform dark:text-slate-400 ${
                    mobileExpanded ? 'rotate-0' : '-rotate-90'
                  }`}
                />
              </button>
            ) : (
              // 데스크톱(md+) — 정적 heading. button 없음 → aria-expanded 의미 충돌 0.
              <div
                role="heading"
                aria-level={3}
                className="mt-3 px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                {heading}
              </div>
            )}
            {/*
              항목 컨테이너 — 모바일에서는 mobileExpanded 시만 노출, 데스크톱은 항상 노출.
              - 데스크톱(md+): md:flex 로 강제 노출 (accordion 무관).
              - 모바일(<md): mobileExpanded 시 flex, 아니면 hidden.
              - 키보드 SR: aria-hidden 은 모바일 collapsed 시만 true.
            */}
            <div
              id={panelId}
              className={`flex-col gap-1 ${mobileExpanded ? 'flex' : 'hidden'} md:flex`}
              aria-hidden={mobileExpanded ? undefined : true}
            >
              {group.items.map((item) => {
                const active = isActive(pathname, currentQuery, item.href, allHrefs);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                      active
                        ? 'bg-primary-50 font-medium text-primary dark:bg-primary-800/40 dark:text-primary-100'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
