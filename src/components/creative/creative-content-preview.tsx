'use client';

/**
 * Creative 자산 콘텐츠 미리보기 — type별로 content JSON 을 운영자에게 시각화.
 *
 * BE mock content 형상(server/src/routes/creative.ts buildMockContent 정합):
 *  - CAROUSEL    : { slides: [{ order, title, body, imageUrl }] }
 *  - FEED_AD     : { headline, body, imageUrl }
 *  - FITTING_CARD: { caption, beforeImageUrl, afterImageUrl }
 *  - THREADS     : { posts: string[] }
 *  - BLOG        : { title, markdown }
 *  - MOTION_REEL : { scenes: [{ order, script }], durationSec }
 *
 * 이미지는 외부 호스트(예: placeholder.test) 가 대부분이고 next.config.js domains 추가는
 * MVP 보류 — 안전한 <img loading="lazy" /> + onError 시 fallback placeholder 로 렌더.
 * AI 표시 배지는 brief 상세 상위에서 이미 노출되므로 본 컴포넌트는 콘텐츠 본문만 책임.
 */
import Image from 'next/image';
import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { safeImageSrc } from '@/lib/url';
import type { CreativeAsset, CreativeAssetType } from '@/types';

// ─── 안전 추출 헬퍼 ─────────────────────────────────────────────────────────

function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}
function asNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}
function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function asObject(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

// ─── 이미지 (외부 호스트 + 실패 fallback) ────────────────────────────────────

function PreviewImage({ src, alt, className }: { src?: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const safe = safeImageSrc(src);
  if (!safe || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 dark:bg-slate-700 text-slate-400 ${className ?? ''}`}
        role="img"
        aria-label={`${alt} (이미지 없음)`}
      >
        <ImageOff className="h-6 w-6" aria-hidden />
      </div>
    );
  }
  // CR-fix W4-6 (정하린) — next/image + unoptimized + fill (className 임의 크기 대응).
  //   부모 컨테이너에 position relative + 명시 크기 필요 (호출자 className 책임).
  return (
    <div className={`relative ${className ?? ''}`}>
      <Image
        src={safe}
        alt={alt}
        fill
        unoptimized
        onError={() => setFailed(true)}
        sizes="(max-width: 768px) 100vw, 50vw"
        className="object-contain"
      />
    </div>
  );
}

// ─── type 별 렌더러 ─────────────────────────────────────────────────────────

function CarouselPreview({ content }: { content: Record<string, unknown> }) {
  const slides = asArray(content.slides).map(asObject);
  if (slides.length === 0) return <EmptyContentPreview />;
  return (
    <ol className="grid gap-3 sm:grid-cols-2" aria-label="캐러셀 슬라이드 목록">
      {slides.map((s, i) => {
        const title = asString(s.title) ?? `슬라이드 ${asNumber(s.order) ?? i + 1}`;
        const body = asString(s.body);
        const imageUrl = asString(s.imageUrl);
        return (
          <li key={i} className="overflow-hidden rounded-md border bg-white dark:bg-slate-900">
            <PreviewImage src={imageUrl} alt={title} className="aspect-video w-full object-cover" />
            <div className="p-3">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{title}</p>
              {body && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{body}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function FeedAdPreview({ content }: { content: Record<string, unknown> }) {
  const headline = asString(content.headline);
  const body = asString(content.body);
  const imageUrl = asString(content.imageUrl);
  if (!headline && !body && !imageUrl) return <EmptyContentPreview />;
  return (
    <div className="overflow-hidden rounded-md border bg-white dark:bg-slate-900 sm:max-w-md">
      <PreviewImage src={imageUrl} alt={headline ?? '피드 광고 이미지'} className="aspect-square w-full object-cover" />
      <div className="p-4">
        {headline && <p className="text-base font-semibold text-slate-800 dark:text-slate-100">{headline}</p>}
        {body && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{body}</p>}
      </div>
    </div>
  );
}

function FittingCardPreview({ content }: { content: Record<string, unknown> }) {
  const caption = asString(content.caption);
  const before = asString(content.beforeImageUrl);
  const after = asString(content.afterImageUrl);
  if (!caption && !before && !after) return <EmptyContentPreview />;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <figure className="overflow-hidden rounded-md border bg-white dark:bg-slate-900">
          <PreviewImage src={before} alt="피팅 전" className="aspect-square w-full object-cover" />
          <figcaption className="p-2 text-center text-xs text-slate-500 dark:text-slate-400">Before</figcaption>
        </figure>
        <figure className="overflow-hidden rounded-md border bg-white dark:bg-slate-900">
          <PreviewImage src={after} alt="피팅 후" className="aspect-square w-full object-cover" />
          <figcaption className="p-2 text-center text-xs text-slate-500 dark:text-slate-400">After (AI 피팅)</figcaption>
        </figure>
      </div>
      {caption && <p className="text-sm text-slate-700 dark:text-slate-200">{caption}</p>}
    </div>
  );
}

function ThreadsPreview({ content }: { content: Record<string, unknown> }) {
  const posts = asArray(content.posts)
    .map((p) => asString(p))
    .filter((p): p is string => Boolean(p));
  if (posts.length === 0) return <EmptyContentPreview />;
  return (
    <ol className="space-y-2" aria-label="Threads 포스트 목록">
      {posts.map((p, i) => (
        <li
          key={i}
          className="rounded-md border bg-white dark:bg-slate-900 p-3 text-sm text-slate-700 dark:text-slate-200"
        >
          <span className="mr-2 text-xs font-medium text-slate-400">#{i + 1}</span>
          {p}
        </li>
      ))}
    </ol>
  );
}

function BlogPreview({ content }: { content: Record<string, unknown> }) {
  const title = asString(content.title);
  const markdown = asString(content.markdown);
  if (!title && !markdown) return <EmptyContentPreview />;
  return (
    <article className="rounded-md border bg-white dark:bg-slate-900 p-5">
      {title && <h4 className="text-lg font-semibold text-slate-800 dark:text-slate-100">{title}</h4>}
      {markdown && (
        // markdown 파서 미도입(MVP) — 줄바꿈/들여쓰기 보존을 위해 pre + 한국어 본문 그대로.
        <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-6 text-slate-700 dark:text-slate-200">
          {markdown}
        </pre>
      )}
    </article>
  );
}

function MotionReelPreview({ content }: { content: Record<string, unknown> }) {
  const scenes = asArray(content.scenes).map(asObject);
  const durationSec = asNumber(content.durationSec);
  if (scenes.length === 0 && durationSec === undefined) return <EmptyContentPreview />;
  return (
    <div className="space-y-3">
      {durationSec !== undefined && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          총 길이 <span className="font-medium tabular-nums text-slate-700 dark:text-slate-200">{durationSec}초</span>
        </p>
      )}
      <ol className="space-y-2" aria-label="모션 릴 씬 목록">
        {scenes.map((s, i) => {
          const order = asNumber(s.order) ?? i + 1;
          const script = asString(s.script);
          return (
            <li key={i} className="rounded-md border bg-white dark:bg-slate-900 p-3">
              <p className="text-xs font-medium text-slate-400">씬 {order}</p>
              {script && <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{script}</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ─── 빈 상태 ────────────────────────────────────────────────────────────────

function EmptyContentPreview() {
  return (
    <div className="rounded-md border border-dashed bg-slate-50 dark:bg-slate-800 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
      미리보기 불가 — 콘텐츠 데이터가 비어 있습니다.
    </div>
  );
}

// ─── 외부 진입점 ────────────────────────────────────────────────────────────

const RENDERERS: Record<
  CreativeAssetType,
  (props: { content: Record<string, unknown> }) => JSX.Element
> = {
  CAROUSEL: CarouselPreview,
  FEED_AD: FeedAdPreview,
  FITTING_CARD: FittingCardPreview,
  THREADS: ThreadsPreview,
  BLOG: BlogPreview,
  MOTION_REEL: MotionReelPreview,
};

export function CreativeContentPreview({ asset }: { asset: CreativeAsset }) {
  const content = asObject(asset.content);
  if (Object.keys(content).length === 0) return <EmptyContentPreview />;
  const Renderer = RENDERERS[asset.type];
  if (!Renderer) return <EmptyContentPreview />;
  return <Renderer content={content} />;
}
