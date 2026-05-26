'use client';

/**
 * Wholesale Directory 페이지 — R21-3 (김하은, 송민호 R19-3 P2 BE 라이브 정합).
 *
 * **gap-analysis R12 (김나현)** 후속 — 셀러나우 벤치마크. 800+ 도매 사이트 메타 archive.
 * 어댑터로 잡히지 않는 신규 도매처를 디렉토리 검색 → Custom Sourcing Request 발송.
 *
 * **워크플로우**:
 *   1) OPERATOR+ 이상 진입 — 디렉토리 검색 (카테고리/국가/검증 필터).
 *   2) 카드 리스트 — 도매처별 이름/국가/카테고리/연락처/검증 상태.
 *   3) OWNER 만 "신규 추가" 가능 — 시드 무결성 보호.
 *
 * Tailwind 표준 클래스만 사용.
 */
import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  ExternalLink,
  Globe,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import {
  useWholesaleDirectory,
  useCreateWholesaleDirectory,
} from '@/hooks/use-wholesale-directory';
import { canOperate, hasRole } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { safeExternalHref } from '@/lib/url';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Tooltip } from '@/components/ui/tooltip';
import { EmptyView, ErrorView, LoadingView } from '@/components/ui/status-views';
import type {
  WholesaleDirectoryEntry,
  WholesaleDirectoryListQuery,
} from '@/types';

// ISO 3166-1 alpha-2 — 주요 국가만 우선 노출 (BE 검증은 [A-Z]{2} 모두 허용).
const COUNTRY_OPTIONS: ReadonlyArray<{ value: string; label: string; flag: string }> = [
  { value: '', label: '전체 국가', flag: '' },
  { value: 'KR', label: '한국', flag: 'KR' },
  { value: 'CN', label: '중국', flag: 'CN' },
  { value: 'US', label: '미국', flag: 'US' },
  { value: 'JP', label: '일본', flag: 'JP' },
  { value: 'VN', label: '베트남', flag: 'VN' },
  { value: 'TH', label: '태국', flag: 'TH' },
];

const COUNTRY_LABEL: Record<string, string> = {
  KR: '한국',
  CN: '중국',
  US: '미국',
  JP: '일본',
  VN: '베트남',
  TH: '태국',
};

export default function WholesaleDirectoryPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const canEnter = canOperate(me?.role);
  const canCreate = hasRole(me?.role, ['OWNER']);

  const [category, setCategory] = useState('');
  const [country, setCountry] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const query: WholesaleDirectoryListQuery = useMemo(
    () => ({
      category: category.trim() || undefined,
      country: country || undefined,
      verifiedOnly: verifiedOnly || undefined,
      page,
      limit: 20,
    }),
    [category, country, verifiedOnly, page],
  );

  const listQuery = useWholesaleDirectory(query, { enabled: canEnter });

  // 권한 가드 — VIEWER 진입 차단.
  if (!meLoading && !canEnter) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="도매 디렉토리"
          description="국내/해외 도매 사이트 archive — Custom Sourcing Request 진입점."
        />
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" aria-hidden />
          <div className="text-sm text-amber-900">
            <p className="font-semibold">권한이 필요합니다</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              도매 디렉토리는 OPERATOR 이상의 권한이 필요합니다.
            </p>
            <Link
              href="/"
              className="mt-2 inline-flex items-center text-xs font-medium text-amber-900 hover:underline"
            >
              대시보드로 이동
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="도매 디렉토리"
        description="국내/해외 도매 사이트 archive — 어댑터 미커버 카테고리/소재지의 신규 도매처를 발견하고 Custom Sourcing Request 발송."
        action={
          canCreate ? (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
              aria-label="신규 도매처 추가"
            >
              <Plus className="h-4 w-4" aria-hidden />
              신규 추가
            </button>
          ) : null
        }
      />

      {/* 정책 안내 — gap-analysis R12 출처 */}
      <div
        role="note"
        aria-label="도매 디렉토리 안내"
        className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-4"
      >
        <Building2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" aria-hidden />
        <div className="text-sm text-slate-700 dark:text-slate-200">
          {/* Z-21 fix (2026-05-26) — dev 메타(R12 + workspaceId null + JSONB) 제거, 운영자 친화. */}
          <p className="font-semibold">도매 디렉토리 — 800+ 도매처 archive</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            시드 800+ 도매 사이트 + 워크스페이스 사설 항목 양립. 카테고리 부분 매칭 지원.
            OWNER 만 신규 항목 추가 가능. 검색 → 도매처 확인 → 외부 사이트 진입 → 소싱 요청 발송.
          </p>
        </div>
      </div>

      {/* 토스트 */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {toast}
        </div>
      )}

      {/* 필터 영역 */}
      <div className="grid gap-3 rounded-lg border bg-white dark:bg-slate-900 p-3 sm:grid-cols-3">
        <div>
          <label htmlFor="dir-category" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            카테고리
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden
            />
            <input
              id="dir-category"
              type="text"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              placeholder="예: 펫의류 / 강아지옷"
              maxLength={100}
              className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 py-1.5 pl-8 pr-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>

        <div>
          <label htmlFor="dir-country" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            국가
          </label>
          <select
            id="dir-country"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setPage(1);
            }}
            className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {COUNTRY_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => {
                setVerifiedOnly(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
            />
            검증 완료만
          </label>
        </div>
      </div>

      {/* 결과 영역 */}
      {meLoading || listQuery.isLoading ? (
        <LoadingView />
      ) : listQuery.isError ? (
        <ErrorView error={listQuery.error} onRetry={() => void listQuery.refetch()} />
      ) : !listQuery.data || listQuery.data.items.length === 0 ? (
        <EmptyView
          label={
            category || country || verifiedOnly
              ? '현재 필터에 매칭되는 도매처가 없습니다.'
              : '디렉토리가 비어 있습니다. OWNER 가 "신규 추가" 로 항목을 등록할 수 있습니다.'
          }
        />
      ) : (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
            전체 {listQuery.data.total.toLocaleString('ko-KR')}건 표시
          </p>
          <div
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            role="list"
            aria-label="도매 디렉토리 카드 그리드"
          >
            {listQuery.data.items.map((entry) => (
              <DirectoryCard key={entry.id} entry={entry} />
            ))}
          </div>
          <Pagination
            page={listQuery.data.page}
            totalPages={listQuery.data.totalPages}
            onPageChange={setPage}
          />
        </>
      )}

      {/* 신규 추가 모달 */}
      {showCreateModal && canCreate && (
        <CreateModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={(name) => {
            setShowCreateModal(false);
            setToast(`신규 도매처 등록 완료: ${name}`);
            window.setTimeout(() => setToast(null), 4000);
          }}
        />
      )}
    </div>
  );
}

// ─── 카드 ────────────────────────────────────────────────────────────────────

function DirectoryCard({ entry }: { entry: WholesaleDirectoryEntry }) {
  const isVerified = entry.verifiedAt !== null;
  const countryLabel = COUNTRY_LABEL[entry.countryCode] ?? entry.countryCode;

  // categoryPath: string[][] — 각 hierarchy 를 " > " 로, hierarchy 간을 " · " 로.
  const categoryFlat = entry.categoryPath
    .map((hierarchy) => hierarchy.join(' > '))
    .filter((s) => s.length > 0);

  return (
    <article
      role="listitem"
      className="flex flex-col gap-3 rounded-lg border bg-white dark:bg-slate-900 p-4 shadow-sm transition-colors hover:border-primary/40"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{entry.name}</h3>
        {isVerified ? (
          // R34-A (신예진 + 강유나 + 김하은) — title → Tooltip.
          <Tooltip content={`검증 완료 ${new Date(entry.verifiedAt!).toLocaleDateString('ko-KR')}`}>
            <span
              tabIndex={0}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-[10px] font-medium text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              <ShieldCheck className="h-3 w-3" aria-hidden />
              검증
            </span>
          </Tooltip>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
            미검증
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 dark:bg-slate-800 px-2 py-0.5">
          <Globe className="h-3 w-3" aria-hidden />
          {countryLabel}
        </span>
        {entry.workspaceId === null && (
          // R34-A (신예진 + 강유나 + 김하은) — title → Tooltip.
          <Tooltip content="전역 시드 (모든 워크스페이스 공통)">
            <span
              tabIndex={0}
              className="inline-flex min-h-11 items-center gap-1 rounded-md bg-indigo-50 px-3 py-1.5 text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-indigo-950/30 dark:text-indigo-300"
            >
              <Sparkles className="h-3 w-3" aria-hidden />
              전역
            </span>
          </Tooltip>
        )}
      </div>

      {categoryFlat.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {categoryFlat.slice(0, 3).map((c, i) => (
            <span
              key={`${entry.id}-cat-${i}`}
              className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[10px] text-slate-600 dark:text-slate-300"
            >
              {c}
            </span>
          ))}
          {categoryFlat.length > 3 && (
            // R34-A (신예진 + 강유나 + 김하은) — title → Tooltip.
            <Tooltip content={categoryFlat.slice(3).join(' · ')}>
              <span
                tabIndex={0}
                className="inline-flex min-h-11 items-center rounded-full bg-slate-100 dark:bg-slate-700 px-3 py-1.5 text-[10px] text-slate-500 dark:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                +{categoryFlat.length - 3}
              </span>
            </Tooltip>
          )}
        </div>
      )}

      {entry.phone && (
        <p className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          <Phone className="h-3 w-3" aria-hidden />
          {entry.phone}
        </p>
      )}

      {/* CR-fix B6-1 (조현우) — safeExternalHref scheme 가드 (wholesale entry website 는 운영자 수동 입력 영역 = 가장 위험). */}
      <div className="mt-auto flex items-center justify-between border-t pt-3">
        {/* R34-A (신예진 + 강유나 + 김하은) — title → Tooltip. */}
        <Tooltip content={entry.website}>
          <p
            tabIndex={0}
            className="inline-flex min-h-11 items-center break-all text-[10px] text-slate-500 dark:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {entry.website.replace(/^https?:\/\//, '').slice(0, 30)}
            {entry.website.length > 38 ? '…' : ''}
          </p>
        </Tooltip>
        {(() => {
          const safe = safeExternalHref(entry.website);
          return safe ? (
            <a
              href={safe}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label={`${entry.name} 사이트 새 탭으로 열기`}
            >
              방문
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-400" title="유효하지 않은 URL">
              URL 무효
            </span>
          );
        })()}
      </div>
    </article>
  );
}

// ─── 신규 추가 모달 ──────────────────────────────────────────────────────────

interface CreateModalProps {
  onClose: () => void;
  onSuccess: (name: string) => void;
}

function CreateModal({ onClose, onSuccess }: CreateModalProps) {
  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('KR');
  const [website, setWebsite] = useState('');
  const [phone, setPhone] = useState('');
  const [categoryInput, setCategoryInput] = useState('');
  const [categoryPath, setCategoryPath] = useState<string[][]>([]);
  const [verified, setVerified] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const create = useCreateWholesaleDirectory();

  // Z-18 fix (2026-05-26) — D-Z-CIG-038 ESC 키 닫기 (다른 modal 패턴 정합).
  //   wholesale-directory CreateModal 만 ESC 핸들러 부재 → WCAG 2.1 AA 미달.
  //   fix: keydown listener + body scroll lock + cleanup.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !create.isPending) onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, create.isPending]);

  const onAddCategory = () => {
    const trimmed = categoryInput.trim();
    if (trimmed.length === 0) return;
    // " > " 또는 "/" 구분자로 hierarchy 분해
    const hierarchy = trimmed
      .split(/\s*[>/]\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 100)
      .slice(0, 5);
    if (hierarchy.length === 0) return;
    if (categoryPath.length >= 10) {
      setFormError('카테고리 hierarchy 는 최대 10개까지 추가할 수 있습니다.');
      return;
    }
    setCategoryPath([...categoryPath, hierarchy]);
    setCategoryInput('');
    setFormError(null);
  };

  const onRemoveCategory = (idx: number) => {
    setCategoryPath(categoryPath.filter((_, i) => i !== idx));
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (name.trim().length === 0) {
      setFormError('도매처 이름을 입력하세요.');
      return;
    }
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      setFormError('국가 코드는 대문자 2자 (예: KR, CN) 여야 합니다.');
      return;
    }
    try {
      const u = new URL(website.trim());
      if (!u.protocol.startsWith('http')) {
        setFormError('웹사이트는 http/https URL 이어야 합니다.');
        return;
      }
    } catch {
      setFormError('웹사이트는 유효한 URL 이어야 합니다.');
      return;
    }

    create.mutate(
      {
        name: name.trim(),
        categoryPath,
        countryCode,
        website: website.trim(),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        verified,
      },
      {
        onSuccess: (created) => onSuccess(created.name),
      },
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dir-create-title"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4"
    >
      <div className="my-8 w-full max-w-xl rounded-lg bg-white dark:bg-slate-900 shadow-xl">
        <form onSubmit={onSubmit}>
          <header className="flex items-center justify-between border-b px-5 py-3">
            <h2 id="dir-create-title" className="text-base font-semibold text-slate-800 dark:text-slate-100">
              신규 도매처 추가
            </h2>
            <button
              type="button"
              onClick={onClose}
              disabled={create.isPending}
              aria-label="닫기"
              className="rounded-md p-1 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </header>

          <div className="space-y-4 px-5 py-4">
            {/* name */}
            <div>
              <label htmlFor="dir-name" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                도매처 이름 <span className="text-red-600">*</span>
              </label>
              <input
                id="dir-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: 도매매 / 1688.com"
                maxLength={200}
                required
                className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            {/* country + website (그리드) */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="dir-country-code"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  국가 코드 <span className="text-red-600">*</span>
                </label>
                <select
                  id="dir-country-code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {COUNTRY_OPTIONS.filter((c) => c.value !== '').map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label} ({c.value})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="dir-phone" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  전화번호 <span className="text-[10px] text-slate-400">(선택)</span>
                </label>
                <input
                  id="dir-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="예: 02-1234-5678"
                  maxLength={200}
                  className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            {/* website */}
            <div>
              <label htmlFor="dir-website" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                웹사이트 URL <span className="text-red-600">*</span>
              </label>
              <input
                id="dir-website"
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://domeggook.com"
                maxLength={500}
                required
                className="w-full min-h-11 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            {/* categoryPath */}
            <div>
              <label
                htmlFor="dir-category-input"
                className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                카테고리 hierarchy
                <span className="ml-1 text-[10px] text-slate-400">
                  (예: 펫의류 &gt; 강아지옷 — 최대 10개)
                </span>
              </label>
              <div className="flex gap-2">
                <input
                  id="dir-category-input"
                  type="text"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onAddCategory();
                    }
                  }}
                  placeholder="펫의류 > 강아지옷"
                  maxLength={500}
                  className="min-w-0 flex-1 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <button
                  type="button"
                  onClick={onAddCategory}
                  disabled={categoryInput.trim().length === 0 || categoryPath.length >= 10}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" aria-hidden />
                  추가
                </button>
              </div>
              {categoryPath.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {categoryPath.map((hierarchy, idx) => (
                    <span
                      key={`cat-${idx}`}
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700"
                    >
                      {hierarchy.join(' > ')}
                      <button
                        type="button"
                        onClick={() => onRemoveCategory(idx)}
                        aria-label={`${hierarchy.join(' > ')} 제거`}
                        className="rounded-full hover:bg-indigo-100"
                      >
                        <X className="h-3 w-3" aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* verified */}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
              <input
                type="checkbox"
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
              />
              즉시 검증 완료 표기 (OWNER 책임)
            </label>

            {/* 에러 */}
            {formError && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </p>
            )}
            {create.error && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                {toErrorMessage(create.error)}
              </p>
            )}
          </div>

          <footer className="flex items-center justify-end gap-2 border-t bg-slate-50 dark:bg-slate-800 px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              disabled={create.isPending}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={create.isPending}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:bg-slate-300"
            >
              {create.isPending ? (
                '등록 중…'
              ) : (
                <>
                  <Check className="h-4 w-4" aria-hidden />
                  등록
                </>
              )}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
