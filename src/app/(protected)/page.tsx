'use client';

/**
 * 운영자 대시보드 — 모듈 카드 그리드.
 *
 * role 가드: 카드별 requireRoles 가 있으면 me.role 이 그 안에 있을 때만 노출.
 * 감사 로그 카드는 OWNER/ADMIN 만 — 사이드바와 동일한 가드(시각 신호 일관성).
 */
import Link from 'next/link';
import { useMe } from '@/hooks/use-auth';
import { hasRole } from '@/lib/auth';
import { useKpiSummary } from '@/hooks/use-analytics';
import { KpiCard } from '@/components/analytics/kpi-card';
import type { UserRole } from '@/types';

interface ModuleCard {
  href: string;
  title: string;
  desc: string;
  requireRoles?: UserRole[];
}

const MODULES: ModuleCard[] = [
  { href: '/sourcing', title: 'Sourcing Intelligence', desc: '도매 상품 수집·분석·소싱 실행' },
  { href: '/candidates', title: '소싱 후보', desc: '후보 검수 · 승인/보류/거절' },
  { href: '/connector', title: 'MongPet Connector', desc: 'dry-run · Product Draft 생성' },
  { href: '/creative', title: 'Creative Studio', desc: '콘텐츠 생성 · QA' },
  { href: '/approval', title: 'Approval Queue', desc: '콘텐츠 승인 · override' },
  { href: '/posts', title: '발행 · Export', desc: '승인 자산 예약/발행/내보내기' },
  { href: '/performance', title: 'Performance Loop', desc: '성과 동기화 · 소싱 피드백' },
  {
    href: '/audit-logs',
    title: '감사 로그',
    desc: '운영 의사결정·연동 이벤트 추적 (OWNER/ADMIN)',
    requireRoles: ['OWNER', 'ADMIN'],
  },
];

export default function Home() {
  const { data: me } = useMe();
  const visible = MODULES.filter((m) => !m.requireRoles || hasRole(me?.role, m.requireRoles));
  // HBA O1-E — 진입 즉시 북극성 지표(AI 피팅 시작률) 요약. 기간 미설정 → BE default 30일. VIEWER 도 200.
  const kpiQuery = useKpiSummary({});
  const fittingKpi = kpiQuery.data?.kpis.find((k) => k.id === 'fitting_start_rate');
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">운영자 대시보드</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          도매 소싱 → MongPet Draft → 콘텐츠 → 성과 루프. 외부 승인 ≠ MongPet 게시.
        </p>
      </div>

      {/* HBA O1-E — 북극성 KPI mini-card (진입 즉시 1순위 지표 가시화, /analytics 2-click penalty 제거) */}
      {fittingKpi && (
        <div className="rounded-lg border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-4 dark:border-amber-800 dark:from-slate-800 dark:to-slate-900">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">북극성 지표 (PRD §18 #9)</p>
            <Link href="/analytics" className="text-xs font-medium text-primary hover:underline">
              성과 분석 →
            </Link>
          </div>
          <div className="max-w-sm">
            <KpiCard kpi={fittingKpi} primary />
          </div>
        </div>
      )}
      {kpiQuery.isLoading && (
        <div className="h-32 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" aria-hidden />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((m) => (
          <Link
            key={m.href}
            href={m.href}
            className="block rounded-lg border bg-white p-5 transition-colors hover:border-primary hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-primary-400 dark:hover:bg-slate-700"
          >
            <p className="font-semibold text-slate-900 dark:text-slate-100">{m.title}</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{m.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
