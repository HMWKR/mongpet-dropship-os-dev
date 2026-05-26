'use client';

/**
 * 신규 브랜드 가이드 작성 — OPERATOR+ 만 진입. VIEWER 는 안내 후 목록으로.
 *
 * `/brand-guides/[id]` 와 분리한 이유:
 *  - 단일 동적 라우트(`[id]/page.tsx`) 에서 'new' 를 sentinel 로 받으면 useParams 가 UUID 검증을 통과시키기 어렵고
 *    useQuery 가 'new' 로 GET /:id 호출 시 BE 가 400(잘못된 ID) 응답 → 불필요한 에러 UI.
 *  - 라우트 분리가 의도 명확 + 잘못된 fetch 0.
 */
import Link from 'next/link';
import { useMe } from '@/hooks/use-auth';
import { canOperate } from '@/lib/auth';
import { PageHeader } from '@/components/ui/page-header';
import { BrandGuideForm } from '@/components/creative/brand-guide-form';

export default function NewBrandGuidePage() {
  const { data: user, isLoading } = useMe();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="브랜드 가이드 작성" />
        <p className="text-sm text-slate-500 dark:text-slate-400">권한 확인 중…</p>
      </div>
    );
  }

  if (!canOperate(user?.role)) {
    return (
      <div className="space-y-6">
        <PageHeader title="브랜드 가이드 작성" />
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800"
        >
          <p>브랜드 가이드 생성 권한이 없습니다 (뷰어). 운영자 권한 이상이 필요합니다.</p>
          <Link
            href="/brand-guides"
            className="inline-flex min-h-11 items-center rounded-md border border-amber-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-amber-700 hover:bg-amber-100"
          >
            목록으로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="브랜드 가이드 작성"
        description="콘텐츠 생성 시 톤·금칙어·해시태그를 강제할 정보 자산을 만듭니다."
      />
      <BrandGuideForm mode={{ kind: 'create' }} />
    </div>
  );
}
