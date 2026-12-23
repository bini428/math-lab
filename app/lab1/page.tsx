'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import LabTabContent from '@/components/LabTabContent';
import { getStudent, StudentInfo } from '@/lib/student';

type LabTab = 'coin' | 'dice';

const EMPTY_SUBSCRIBE = () => () => {};

export default function Lab1Page() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<LabTab>('coin');

  const isClient = useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false
  );

  const student: StudentInfo | null = useMemo(
    () => (isClient ? getStudent() : null),
    [isClient]
  );

  // 규칙 6: 학생 정보 확인 (없으면 '/'로 리다이렉트)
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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* 상단 바: 사이트 이름, 학생 닉네임, '메뉴로' 버튼 */}
      <Header showMenuButton={true} />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* 실험실 소개 헤더 */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-blue-100 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-3 py-1 bg-blue-100 text-blue-700 text-sm font-bold rounded-full">
                실험실 1
              </span>
              <span className="text-sm font-semibold text-gray-400">
                1차시 (45분)
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              동전과 주사위 실험실
            </h2>
            <p className="text-base sm:text-lg text-gray-600 mt-1">
              ① 예측하기 → ② 실험하기 → ③ 결과 보기 → ④ 설명 쓰기 순서로 탐구합니다.
            </p>
          </div>
        </div>

        {/* 상단 탭 2개: '동전' & '주사위' 모두 활성화 */}
        <div
          role="tablist"
          aria-label="실험 종류 선택"
          className="flex flex-wrap items-center gap-3 border-b border-slate-200 pb-2"
        >
          {/* 동전 탭 */}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'coin'}
            aria-label="동전 던지기 탭"
            onClick={() => setActiveTab('coin')}
            className={`min-h-[48px] px-6 py-2.5 rounded-2xl text-lg font-extrabold transition-all flex items-center gap-2 cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
              activeTab === 'coin'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                : 'bg-white text-gray-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <span>🪙 동전 던지기</span>
          </button>

          {/* 주사위 탭 */}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'dice'}
            aria-label="주사위 굴리기 탭"
            onClick={() => setActiveTab('dice')}
            className={`min-h-[48px] px-6 py-2.5 rounded-2xl text-lg font-extrabold transition-all flex items-center gap-2 cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
              activeTab === 'dice'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                : 'bg-white text-gray-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <span>🎲 주사위 굴리기</span>
          </button>
        </div>

        {/* 탭 내용 영역: 동전과 주사위 분리 렌더링 */}
        {activeTab === 'coin' ? (
          <LabTabContent
            key="coin"
            id="coin"
            title="동전"
            predictionQuestion="동전을 아주 많이 던지면 앞면이 나오는 비율은 몇 %쯤 될까요?"
            unit="%"
            defaultValue={50}
            sentenceTemplate="시행 횟수가 많아질수록 앞면이 나오는 비율은 "
          />
        ) : (
          <LabTabContent
            key="dice"
            id="dice"
            title="주사위"
            predictionQuestion="주사위를 아주 많이 던지면 1의 눈이 나오는 비율은 몇 %쯤 될까요?"
            unit="%"
            defaultValue={17}
            sentenceTemplate="시행 횟수가 많아질수록 1의 눈이 나오는 비율은 "
          />
        )}
      </main>
    </div>
  );
}
