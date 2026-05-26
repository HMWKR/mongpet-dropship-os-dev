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
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">운영자 대시보드</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          도매 소싱 → MongPet Draft → 콘텐츠 → 성과 루프. 외부 승인 ≠ MongPet 게시.
        </p>
      </div>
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
