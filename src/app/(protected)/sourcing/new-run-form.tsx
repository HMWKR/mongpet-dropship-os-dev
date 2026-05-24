'use client';

/**
 * New Run 폼 — 키워드/카테고리/마진율/가격범위/플랫폼 → POST /api/sourcing-runs.
 *
 * categoryPath 는 쉼표 구분 입력(예: DOG,APPAREL,WINTER). targetMarginRate 는 % 입력 → 0~1 변환.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { useCreateSourcingRun } from '@/hooks/use-sourcing';
import { toErrorMessage } from '@/lib/error-message';

type Platform = 'DOMEGGOOK' | 'OWNERCLAN';

export function NewRunForm({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const router = useRouter();
  const create = useCreateSourcingRun();
  const [keyword, setKeyword] = useState('');
  const [categoryPath, setCategoryPath] = useState('DOG,APPAREL');
  const [marginPct, setMarginPct] = useState(40);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [platforms, setPlatforms] = useState<Platform[]>(['DOMEGGOOK', 'OWNERCLAN']);

  const togglePlatform = (p: Platform) => {
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const categories = categoryPath
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    create.mutate(
      {
        workspaceId,
        searchIntent: {
          keyword: keyword.trim() || undefined,
          categoryPath: categories.length ? categories : undefined,
        },
        businessConditions: {
          targetMarginRate: marginPct / 100,
          minSupplyPrice: minPrice ? Number(minPrice) : undefined,
          maxSupplyPrice: maxPrice ? Number(maxPrice) : undefined,
        },
        platforms: platforms.length ? platforms : ['DOMEGGOOK', 'OWNERCLAN'],
      },
      {
        onSuccess: (run) => {
          onDone();
          router.push(`/sourcing/${run.id}`);
        },
      },
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="keyword" className="mb-1 block text-sm font-medium text-slate-700">
            검색 키워드
          </label>
          <input
            id="keyword"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="예: 강아지 패딩"
            className="w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
        <div>
          <label htmlFor="category" className="mb-1 block text-sm font-medium text-slate-700">
            카테고리 경로 (쉼표 구분)
          </label>
          <input
            id="category"
            value={categoryPath}
            onChange={(e) => setCategoryPath(e.target.value)}
            placeholder="DOG,APPAREL,WINTER"
            className="w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
        <div>
          <label htmlFor="margin" className="mb-1 block text-sm font-medium text-slate-700">
            목표 마진율 (%)
          </label>
          <input
            id="margin"
            type="number"
            min={0}
            max={100}
            value={marginPct}
            onChange={(e) => setMarginPct(Number(e.target.value))}
            className="w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="minPrice" className="mb-1 block text-sm font-medium text-slate-700">
              최소 공급가
            </label>
            <input
              id="minPrice"
              type="number"
              min={0}
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label htmlFor="maxPrice" className="mb-1 block text-sm font-medium text-slate-700">
              최대 공급가
            </label>
            <input
              id="maxPrice"
              type="number"
              min={0}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="w-full rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700">도매 플랫폼</legend>
        <div className="flex gap-4">
          {(['DOMEGGOOK', 'OWNERCLAN'] as Platform[]).map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={platforms.includes(p)}
                onChange={() => togglePlatform(p)}
              />
              {p === 'DOMEGGOOK' ? '도매매' : '오너클랜'}
            </label>
          ))}
        </div>
      </fieldset>

      {create.isError && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {toErrorMessage(create.error)}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          className="rounded-md border px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
        >
          취소
        </button>
        <button
          type="submit"
          disabled={create.isPending}
          className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {create.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          소싱 실행
        </button>
      </div>
    </form>
  );
}
