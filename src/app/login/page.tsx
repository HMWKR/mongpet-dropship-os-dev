'use client';

/**
 * 로그인 페이지 — email/password → POST /api/auth/login → cookie 발급 → / 이동.
 *
 * Phase 2 (cookie SSoT) + Phase 3 middleware:
 *  - 이미 인증된(cig_access cookie 보유) 사용자가 /login 진입 시 middleware 가 SSR 단계에서
 *    / 로 308 redirect — LoginPage 도달 안 함. useMe 호출 0 → 콘솔 노이즈 0.
 *  - 미인증자가 /login 진입 시 middleware 통과 → 폼 노출 → 자격증명 제출 → BE 가 Set-Cookie 응답 →
 *    onSuccess 에서 router.replace('/') (SPA navigation). 다음 진입에서 middleware 가 cookie 보고 통과.
 * 보호 그룹 밖이라 AuthGuard 미적용.
 *
 * 2026-05-23 결함 후속 수정 (이서현 — CONSOLE-NOISE-LOGIN-401):
 *  - 이전: useMe 가 LoginPage 에서도 자동 발화 → 미인증자 401 + silent refresh 401 = 콘솔 2건.
 *  - 수정: useMe 호출 제거. 인증자 자동 리다이렉트는 middleware 가 SSR 단계에서 처리.
 *    LoginPage 는 미인증자 컨텍스트만 도달 — me 호출 0건 → 콘솔 401 0건 보장.
 *  - 단일 로그인 mutation 결과만 router.replace('/') — login 성공 시 BE 가 cookie 발급한 직후라
 *    middleware 도 다음 / 진입을 통과시킴.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { useLogin } from '@/hooks/use-auth';
import { toErrorMessage } from '@/lib/error-message';

export default function LoginPage() {
  const router = useRouter();
  const login = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate(
      { email, password },
      { onSuccess: () => router.replace('/') },
    );
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="w-full max-w-sm rounded-xl border bg-white p-8 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-6 text-center">
          <h1 className="text-xl font-bold text-primary dark:text-primary-300">MongPet CIG OS</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">운영자 콘솔 로그인</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
              이메일
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              placeholder="operator@mongpet.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200">
              비밀번호
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-11 rounded-md border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              placeholder="••••••••"
            />
          </div>
          {login.isError && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">
              {toErrorMessage(login.error)}
            </p>
          )}
          <button
            type="submit"
            disabled={login.isPending}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60 dark:bg-primary-600 dark:hover:bg-primary-700"
          >
            {login.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            로그인
          </button>
        </form>
      </div>
    </div>
  );
}
