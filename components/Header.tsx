'use client';

import React, { useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { getStudent, StudentInfo } from '@/lib/student';

interface HeaderProps {
  showMenuButton?: boolean;
}

const EMPTY_SUBSCRIBE = () => () => {};

export default function Header({ showMenuButton = true }: HeaderProps) {
  const isClient = useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false
  );

  // 브라우저(client) 마운트 이후에만 localStorage 접근하여 Hydration 오류 방지
  const student: StudentInfo | null = useMemo(
    () => (isClient ? getStudent() : null),
    [isClient]
  );

  return (
    <header className="w-full bg-white border-b border-blue-100 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-20 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* 사이트 타이틀 */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/menu"
            aria-label="확률 탐구 실험실 메인 메뉴로 이동"
            className="flex items-center gap-2 group rounded-xl px-1 py-1 focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
          >
            <span className="w-3.5 h-8 bg-blue-600 rounded-sm inline-block group-hover:bg-blue-700 transition-colors shrink-0" />
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight whitespace-nowrap">
              확률 탐구 실험실
            </h1>
          </Link>
          <span className="hidden md:inline-block text-sm px-2.5 py-1 bg-blue-50 text-blue-700 font-medium rounded-full whitespace-nowrap">
            중2 수학
          </span>
        </div>

        {/* 우측 영역: 학생 정보 & 메뉴로 버튼 */}
        <div className="flex items-center gap-2.5 sm:gap-4 ml-auto">
          {student && (
            <div
              aria-label="로그인한 학생 정보"
              className="flex items-center gap-2 bg-blue-50/80 px-3 sm:px-3.5 py-2 rounded-xl text-blue-900"
            >
              <span className="text-xs sm:text-sm font-semibold bg-blue-600 text-white px-2 py-0.5 rounded-md whitespace-nowrap">
                {student.classNum}반 {student.studentNum}번
              </span>
              <span className="font-bold text-base sm:text-lg text-gray-800 whitespace-nowrap">
                {student.nickname}
              </span>
              {student.group && (
                <span className="text-xs sm:text-sm text-gray-500 hidden lg:inline whitespace-nowrap">
                  ({student.group}모둠)
                </span>
              )}
            </div>
          )}

          {showMenuButton && (
            <Link
              href="/menu"
              aria-label="메인 메뉴로 이동"
              className="inline-flex items-center justify-center min-h-[48px] px-5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-lg rounded-xl transition-colors shadow-xs active:scale-[0.98] whitespace-nowrap focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
            >
              메뉴로
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
