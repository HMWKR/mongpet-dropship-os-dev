'use client';

/**
 * 소싱 요청 신규 작성 — R14 NEW-1 (R15-1, 김하은).
 *
 * 필드 (BE createSchema 1:1):
 *   - title              (필수, max 200)
 *   - description        (필수, max 5000)
 *   - categoryPath       (배열, 최대 10개, 각 max 100)
 *   - targetMinPrice     (정수, optional)
 *   - targetMaxPrice     (정수, optional, targetMinPrice <= 가드)
 *   - targetMoq          (정수, optional)
 *   - deadline           (ISO datetime, optional)
 *
 * RBAC: OPERATOR 이상 — VIEWER 진입 시 안내.
 *
 * UX:
 *   - 카테고리 칩 입력 (Enter / 콤마로 추가, X 로 제거)
 *   - 가격 범위 input 두 개 + min > max 클라이언트 가드
 *   - 글자수 카운터 (title 200 / description 5000)
 *   - submit 성공 → 상세 페이지 navigation
 */
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { useMe } from '@/hooks/use-auth';
import { useCreateSourcingRequest } from '@/hooks/use-sourcing-requests';
import { canOperate } from '@/lib/auth';
import { toErrorMessage } from '@/lib/error-message';
import { PageHeader } from '@/components/ui/page-header';
import type { CreateSourcingRequestPayload } from '@/types';

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 5000;
const CATEGORY_MAX = 10;

export default function NewSourcingRequestPage() {
  const router = useRouter();
  const { data: me } = useMe();
  const canCreate = canOperate(me?.role);
  const create = useCreateSourcingRequest();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryPath, setCategoryPath] = useState<string[]>([]);
  const [categoryInput, setCategoryInput] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [moq, setMoq] = useState('');
  const [deadlineDate, setDeadlineDate] = useState(''); // YYYY-MM-DD
  const [formError, setFormError] = useState<string | null>(null);

  if (!canCreate) {
    return (
      <div className="space-y-4">
        <PageHeader title="신규 소싱 요청" description="OPERATOR 이상 권한 필요" />
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
        >
          요청 작성 권한이 없습니다 (뷰어). 운영자에게 문의하세요.
          <div className="mt-3">
            <Link href="/sourcing-requests" className="text-xs text-primary hover:underline">
              소싱 요청 목록으로 돌아가기
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const addCategory = () => {
    const trimmed = categoryInput.trim();
    if (!trimmed) return;
    if (trimmed.length > 100) {
      setFormError('카테고리는 최대 100자입니다.');
      return;
    }
    if (categoryPath.length >= CATEGORY_MAX) {
      setFormError(`카테고리는 최대 ${CATEGORY_MAX}개까지 입력할 수 있습니다.`);
      return;
    }
    if (!categoryPath.includes(trimmed)) {
      setCategoryPath([...categoryPath, trimmed]);
    }
    setCategoryInput('');
    setFormError(null);
  };

  const removeCategory = (cat: string) => {
    setCategoryPath(categoryPath.filter((c) => c !== cat));
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('제목을 입력해 주세요.');
      return;
    }
    if (!description.trim()) {
      setFormError('상세 설명을 입력해 주세요.');
      return;
    }

    const minNum = minPrice ? Number(minPrice) : undefined;
    const maxNum = maxPrice ? Number(maxPrice) : undefined;
    if (minNum !== undefined && (Number.isNaN(minNum) || minNum < 0)) {
      setFormError('최소 가격은 0 이상의 숫자여야 합니다.');
      return;
    }
    if (maxNum !== undefined && (Number.isNaN(maxNum) || maxNum < 0)) {
      setFormError('최대 가격은 0 이상의 숫자여야 합니다.');
      return;
    }
    if (minNum !== undefined && maxNum !== undefined && minNum > maxNum) {
      setFormError('최소 가격이 최대 가격보다 큽니다.');
      return;
    }
    const moqNum = moq ? Number(moq) : undefined;
    if (moqNum !== undefined && (Number.isNaN(moqNum) || moqNum <= 0)) {
      setFormError('MOQ 는 1 이상의 정수여야 합니다.');
      return;
    }

    const payload: CreateSourcingRequestPayload = {
      title: title.trim(),
      description: description.trim(),
      ...(categoryPath.length > 0 ? { categoryPath } : {}),
      ...(minNum !== undefined ? { targetMinPrice: Math.round(minNum) } : {}),
      ...(maxNum !== undefined ? { targetMaxPrice: Math.round(maxNum) } : {}),
      ...(moqNum !== undefined ? { targetMoq: Math.round(moqNum) } : {}),
      ...(deadlineDate ? { deadline: new Date(`${deadlineDate}T23:59:59.999Z`).toISOString() } : {}),
    };

    create.mutate(payload, {
      onSuccess: (req) => {
        router.push(`/sourcing-requests/${req.id}`);
      },
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/sourcing-requests"
          className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-primary"
        >
          <ArrowLeft className="h-3 w-3" aria-hidden /> 소싱 요청 목록
        </Link>
        <PageHeader
          title="신규 소싱 요청"
          description="외부 도매에 없는 상품을 파트너에 직접 요청합니다."
        />
      </div>

      <form onSubmit={onSubmit} className="space-y-5 rounded-lg border bg-white dark:bg-slate-900 p-5">
        {/* 제목 */}
        <div>
          <label htmlFor="title" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            제목 <span className="text-red-500" aria-hidden>*</span>
          </label>
          <input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, TITLE_MAX))}
            maxLength={TITLE_MAX}
            placeholder="예: 강아지 한복 (시즌 추석 한정)"
            required
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p
            className="mt-1 text-right text-[11px] text-slate-500 dark:text-slate-400 tabular-nums"
            aria-live="polite"
          >
            {title.length}/{TITLE_MAX}
          </p>
        </div>

        {/* 상세 설명 */}
        <div>
          <label htmlFor="description" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            상세 설명 <span className="text-red-500" aria-hidden>*</span>
          </label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, DESCRIPTION_MAX))}
            maxLength={DESCRIPTION_MAX}
            rows={5}
            placeholder="원하는 디자인/소재/색상/사이즈 등 상세 스펙. 참고 이미지/URL 도 함께 안내."
            required
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p
            className="mt-1 text-right text-[11px] text-slate-500 dark:text-slate-400 tabular-nums"
            aria-live="polite"
          >
            {description.length}/{DESCRIPTION_MAX}
          </p>
        </div>

        {/* 카테고리 */}
        <div>
          <label htmlFor="category-input" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            카테고리 (선택, 최대 {CATEGORY_MAX}개)
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {categoryPath.map((cat) => (
              <span
                key={cat}
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
              >
                {cat}
                <button
                  type="button"
                  onClick={() => removeCategory(cat)}
                  aria-label={`카테고리 ${cat} 제거`}
                  className="min-h-11 min-w-11 text-slate-500 dark:text-slate-400 hover:text-red-600"
                >
                  <X className="h-3 w-3" aria-hidden />
                </button>
              </span>
            ))}
            <input
              id="category-input"
              type="text"
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addCategory();
                }
              }}
              placeholder="예: APPAREL (Enter 로 추가)"
              maxLength={100}
              disabled={categoryPath.length >= CATEGORY_MAX}
              className="min-w-[200px] flex-1 rounded-md border px-2 py-1 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-slate-50 dark:bg-slate-800"
            />
          </div>
        </div>

        {/* 가격 범위 + MOQ */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="min-price" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
              목표 최소 가격 (₩)
            </label>
            <input
              id="min-price"
              type="number"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              min={0}
              placeholder="0"
              className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label htmlFor="max-price" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
              목표 최대 가격 (₩)
            </label>
            <input
              id="max-price"
              type="number"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              min={0}
              placeholder="0"
              className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label htmlFor="moq" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
              목표 MOQ (수량)
            </label>
            <input
              id="moq"
              type="number"
              value={moq}
              onChange={(e) => setMoq(e.target.value)}
              min={1}
              placeholder="예: 10"
              className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>

        {/* 마감 기한 */}
        <div>
          <label htmlFor="deadline" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            마감 기한 (선택)
          </label>
          <input
            id="deadline"
            type="date"
            value={deadlineDate}
            onChange={(e) => setDeadlineDate(e.target.value)}
            className="rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            미설정 시 무기한. 도래 시 자동 EXPIRED 처리.
          </p>
        </div>

        {/* 에러 */}
        {formError && (
          <p
            role="alert"
            className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {formError}
          </p>
        )}
        {create.error && (
          <p
            role="alert"
            className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {toErrorMessage(create.error)}
          </p>
        )}

        {/* 액션 */}
        <div className="flex justify-end gap-2 border-t pt-4">
          <Link
            href="/sourcing-requests"
            className="min-h-11 rounded-md border bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            취소
          </Link>
          <button
            type="submit"
            disabled={create.isPending}
            className="min-h-11 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {create.isPending ? '작성 중…' : '요청 작성'}
          </button>
        </div>
      </form>
    </div>
  );
}
