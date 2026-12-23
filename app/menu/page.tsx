'use client';

import React, { useEffect, useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import { getStudent, StudentInfo } from '@/lib/student';

const EMPTY_SUBSCRIBE = () => () => {};

export default function MenuPage() {
  const router = useRouter();

  const isClient = useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false
  );

  const student: StudentInfo | null = useMemo(
    () => (isClient ? getStudent() : null),
    [isClient]
  );

  const { isCoinCompleted, isDiceCompleted } = useMemo(() => {
    if (!isClient) return { isCoinCompleted: false, isDiceCompleted: false };
    try {
      return {
        isCoinCompleted: localStorage.getItem('math_lab_coin_completed') === 'true',
        isDiceCompleted: localStorage.getItem('math_lab_dice_completed') === 'true',
      };
    } catch {
      return { isCoinCompleted: false, isDiceCompleted: false };
    }
  }, [isClient]);

  // 규칙 6: 학생 정보 없이 /menu 주소로 바로 들어오면 입장 화면(/)으로 돌려보냄
  useEffect(() => {
    if (isClient && !student) {
      router.replace('/');
    }
  }, [isClient, student, router]);

  if (!isClient || !student) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-lg font-medium text-gray-600">
          <svg
            className="animate-spin h-6 w-6 text-blue-600"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8v8H4z"
            />
          </svg>
          학생 정보를 확인하고 있습니다...
        </div>
      </div>
    );
  }

  const hasAnyProgress = isCoinCompleted || isDiceCompleted;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* 입장 화면을 뺀 모든 화면 위쪽에 공통 상단 바 */}
      <Header showMenuButton={true} />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
        {/* 메뉴 타이틀 영역 */}
        <div className="mb-10 text-center sm:text-left">
          <div className="inline-block px-3 py-1 bg-blue-100 text-blue-700 text-sm font-bold rounded-full mb-3">
            탐구 코스 선택
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight mb-2">
            메인 메뉴
          </h2>
          <p className="text-lg sm:text-xl text-gray-600">
            {student.nickname} 학생, 오늘 탐구할 활동을 선택해 보세요.
          </p>
        </div>

        {/* 카드 2개: 실험실 1 동전과 주사위, 학급 데이터 광장 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
          {/* 카드 1: 실험실 1 동전과 주사위 (활성화) */}
          <div className="bg-white rounded-3xl p-8 border-2 border-blue-500 shadow-md hover:shadow-xl transition-all flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-3.5 py-1.5 bg-blue-100 text-blue-700 text-sm font-bold rounded-full">
                    실험실 1
                  </span>
                  {/* 동전 완료 배지 */}
                  {isCoinCompleted && (
                    <span className="px-3 py-1 bg-blue-50 text-blue-800 text-sm font-extrabold rounded-full flex items-center gap-1 border border-blue-300">
                      <span>✓</span>
                      <span>동전 완료</span>
                    </span>
                  )}
                  {/* 주사위 완료 배지 */}
                  {isDiceCompleted && (
                    <span className="px-3 py-1 bg-orange-50 text-orange-800 text-sm font-extrabold rounded-full flex items-center gap-1 border border-orange-300">
                      <span>✓</span>
                      <span>주사위 완료</span>
                    </span>
                  )}
                </div>
                <span className="text-sm font-semibold text-blue-600">
                  1차시 (45분)
                </span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                실험실 1 동전과 주사위
              </h3>
              {/* 한 줄 설명 */}
              <p className="text-lg text-gray-600 leading-relaxed mb-8">
                동전 던지기와 주사위 굴리기로 확률의 수학적 성질을 직접 탐구합니다.
              </p>
            </div>

            <Link
              href="/lab1"
              aria-label={hasAnyProgress ? '실험실 1 이어하기' : '실험실 1 시작하기'}
              className="flex items-center justify-center min-h-[48px] h-14 w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-lg sm:text-xl rounded-2xl transition-colors shadow-md active:scale-[0.99] focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
            >
              {hasAnyProgress ? '실험실 이어하기 →' : '실험 시작하기 →'}
            </Link>
          </div>

          {/* 카드 2: 학급 데이터 광장 (활성화) */}
          <div className="bg-white rounded-3xl p-8 border-2 border-orange-500 shadow-md hover:shadow-xl transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="px-3.5 py-1.5 bg-orange-100 text-orange-700 text-sm font-bold rounded-full">
                  실시간 공유
                </span>
                <span className="text-sm font-semibold text-orange-600">
                  전체 통계
                </span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">
                학급 데이터 광장
              </h3>
              {/* 한 줄 설명 */}
              <p className="text-lg text-gray-600 leading-relaxed mb-8">
                우리 반 전체의 실험 결과를 모아 실시간으로 큰 수의 법칙을 확인합니다.
              </p>
            </div>

            <Link
              href="/plaza"
              aria-label="학급 데이터 광장 입장하기"
              className="flex items-center justify-center min-h-[48px] h-14 w-full bg-orange-500 hover:bg-orange-600 text-white font-bold text-lg sm:text-xl rounded-2xl transition-colors shadow-md active:scale-[0.99] focus:outline-hidden focus-visible:ring-4 focus-visible:ring-orange-300"
            >
              데이터 광장 입장하기 →
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
