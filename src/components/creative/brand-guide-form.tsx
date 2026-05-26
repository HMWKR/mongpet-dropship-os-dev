'use client';

/**
 * 브랜드 가이드 폼 — 신규/수정 공용.
 *
 * 필드(BE `guide` JSONB 표준 5필드 어댑터 통과):
 *  - name (top-level)
 *  - tone, voiceGuidelines (guide.* string)
 *  - prohibitedKeywords, hashtagPool, brandKeywords (guide.* string[])
 *  - isActive (top-level boolean)
 *
 * A11Y:
 *  - 모든 input/textarea 에 <label htmlFor> 매칭
 *  - 배열 입력은 도움말(aria-describedby) "쉼표(,) 로 구분"
 *  - 에러: role=alert / 성공: role=status aria-live=polite
 *  - 제출 버튼은 mutation pending 동안 disabled + Loader2
 */
import { useState, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import {
  type BrandGuide,
  type BrandGuideShape,
  parseGuideShape,
  serializeGuideShape,
  parseCommaList,
  formatCommaList,
  useCreateBrandGuide,
  useUpdateBrandGuide,
} from '@/hooks/use-brand-guides';
import { toErrorMessage } from '@/lib/error-message';

type Mode = { kind: 'create' } | { kind: 'update'; guide: BrandGuide };

interface Props {
  mode: Mode;
  /** 저장 권한이 없을 때(VIEWER) 전체 비활성 + 안내. */
  readOnly?: boolean;
}

const HELP_ID = {
  prohibited: 'help-prohibited',
  hashtag: 'help-hashtag',
  brand: 'help-brand',
} as const;

export function BrandGuideForm({ mode, readOnly = false }: Props) {
  const router = useRouter();
  const create = useCreateBrandGuide();
  const update = useUpdateBrandGuide();

  // 초기값 — update 모드는 BE 응답에서, create 모드는 빈 값에서.
  const initialShape: BrandGuideShape =
    mode.kind === 'update' ? parseGuideShape(mode.guide.guide) : {
      tone: '',
      voiceGuidelines: '',
      prohibitedKeywords: [],
      hashtagPool: [],
      brandKeywords: [],
    };

  const [name, setName] = useState(mode.kind === 'update' ? mode.guide.name : '');
  const [tone, setTone] = useState(initialShape.tone);
  const [voiceGuidelines, setVoiceGuidelines] = useState(initialShape.voiceGuidelines);
  const [prohibitedInput, setProhibitedInput] = useState(formatCommaList(initialShape.prohibitedKeywords));
  const [hashtagInput, setHashtagInput] = useState(formatCommaList(initialShape.hashtagPool));
  const [brandKeywordsInput, setBrandKeywordsInput] = useState(formatCommaList(initialShape.brandKeywords));
  const [isActive, setIsActive] = useState(mode.kind === 'update' ? mode.guide.isActive : true);

  // update 모드에서 prop guide 가 갱신되면(예: invalidate 후 refetch) state 동기화.
  useEffect(() => {
    if (mode.kind !== 'update') return;
    const s = parseGuideShape(mode.guide.guide);
    setName(mode.guide.name);
    setTone(s.tone);
    setVoiceGuidelines(s.voiceGuidelines);
    setProhibitedInput(formatCommaList(s.prohibitedKeywords));
    setHashtagInput(formatCommaList(s.hashtagPool));
    setBrandKeywordsInput(formatCommaList(s.brandKeywords));
    setIsActive(mode.guide.isActive);
  }, [mode]);

  const pending = create.isPending || update.isPending;
  const mutationError = create.error ?? update.error;
  const updateSuccess = mode.kind === 'update' && update.isSuccess;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const trimmedName = name.trim();
    if (!trimmedName) return; // required 가 가드하지만 trim 후 빈 문자열 방어.
    const shape: BrandGuideShape = {
      tone: tone.trim(),
      voiceGuidelines: voiceGuidelines.trim(),
      prohibitedKeywords: parseCommaList(prohibitedInput),
      hashtagPool: parseCommaList(hashtagInput),
      brandKeywords: parseCommaList(brandKeywordsInput),
    };
    const guidePayload = serializeGuideShape(shape);

    if (mode.kind === 'create') {
      create.mutate(
        { name: trimmedName, guide: guidePayload, isActive },
        {
          onSuccess: (created) => {
            // 생성 후 상세로 이동 — 사용자에게 즉시 편집 가능 진입로 제공.
            router.push(`/brand-guides/${created.id}`);
          },
        },
      );
    } else {
      update.mutate({
        id: mode.guide.id,
        body: { name: trimmedName, guide: guidePayload, isActive },
      });
    }
  };

  const fieldsetDisabled = readOnly || pending;

  return (
    <form onSubmit={handleSubmit} className="space-y-5 rounded-lg border bg-white dark:bg-slate-900 p-5">
      <fieldset disabled={fieldsetDisabled} className="space-y-5 disabled:opacity-70">
        <div>
          <label htmlFor="bg-name" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            이름 <span className="text-red-500" aria-hidden>*</span>
          </label>
          <input
            id="bg-name"
            required
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: MongPet 따뜻한 톤가이드 v1"
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div>
          <label htmlFor="bg-tone" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            톤 (tone)
          </label>
          <input
            id="bg-tone"
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            placeholder="예: 따뜻하고 친근한, 전문가다운"
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div>
          <label htmlFor="bg-voice" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            보이스 가이드라인
          </label>
          <textarea
            id="bg-voice"
            rows={4}
            value={voiceGuidelines}
            onChange={(e) => setVoiceGuidelines(e.target.value)}
            placeholder="예: 반려동물을 '가족'으로 부른다. 과장된 형용사 지양."
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div>
          <label htmlFor="bg-prohibited" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            금칙어 (prohibited keywords)
          </label>
          <input
            id="bg-prohibited"
            aria-describedby={HELP_ID.prohibited}
            value={prohibitedInput}
            onChange={(e) => setProhibitedInput(e.target.value)}
            placeholder="예: 최저가, 100%, 무조건"
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p id={HELP_ID.prohibited} className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            쉼표(,) 로 구분하여 입력합니다. Claim Risk 가드가 참고합니다.
          </p>
        </div>

        <div>
          <label htmlFor="bg-hashtags" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            해시태그 풀 (hashtag pool)
          </label>
          <input
            id="bg-hashtags"
            aria-describedby={HELP_ID.hashtag}
            value={hashtagInput}
            onChange={(e) => setHashtagInput(e.target.value)}
            placeholder="예: #몽펫, #반려동물의류, #AI피팅"
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p id={HELP_ID.hashtag} className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            쉼표(,) 로 구분. 콘텐츠 생성 시 자동 후보로 사용됩니다.
          </p>
        </div>

        <div>
          <label htmlFor="bg-brand-keywords" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
            브랜드 키워드 (brand keywords)
          </label>
          <input
            id="bg-brand-keywords"
            aria-describedby={HELP_ID.brand}
            value={brandKeywordsInput}
            onChange={(e) => setBrandKeywordsInput(e.target.value)}
            placeholder="예: MongPet, 몽펫, AI 피팅"
            className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <p id={HELP_ID.brand} className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            쉼표(,) 로 구분. 카피·해시태그 톤 일관성 검증에 사용됩니다.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            id="bg-active"
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-primary focus:ring-primary"
          />
          <label htmlFor="bg-active" className="text-sm text-slate-700 dark:text-slate-200">
            활성 (brief 작성 시 후보로 노출)
          </label>
        </div>
      </fieldset>

      {mutationError && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {toErrorMessage(mutationError)}
        </p>
      )}
      {updateSuccess && !mutationError && (
        <p role="status" aria-live="polite" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          저장되었습니다.
        </p>
      )}

      <div className="flex justify-end gap-2">
        {mode.kind === 'create' && (
          <button
            type="button"
            onClick={() => router.push('/brand-guides')}
            className="min-h-11 rounded-md border px-4 py-2 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            취소
          </button>
        )}
        <button
          type="submit"
          disabled={readOnly || pending}
          className="flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {mode.kind === 'create' ? '생성' : '저장'}
        </button>
      </div>
    </form>
  );
}
