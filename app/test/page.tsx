'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { generateClientId, SubmissionType } from '@/lib/api';

interface TestResultSummary {
  total: number;
  successCount: number;
  failureCount: number;
  elapsedSeconds: string;
  errors: string[];
}

interface SubmitAttemptResult {
  ok: boolean;
  error?: string;
}

/**
 * 1000번 동전 던지기 무작위 실험 결과 생성 (Math.random 기반)
 */
function createRandomCoinExperiment() {
  const trials = 1000;
  let heads = 0;
  for (let i = 0; i < trials; i++) {
    if (Math.random() < 0.5) {
      heads++;
    }
  }
  const tails = trials - heads;
  const relativeFrequency = Number((heads / trials).toFixed(4));
  const prediction = Math.floor(Math.random() * 101);

  return {
    lab: 'lab1-coin',
    prediction,
    trials,
    counts: { heads, tails },
    relativeFrequency,
  };
}

/**
 * 단건 /api/submit POST 요청 (Promise.all용으로 항상 결과 객체로 귀결)
 */
async function postToSubmitApi(body: {
  type: SubmissionType;
  student: {
    class: number;
    number: number;
    classNum: number;
    studentNum: number;
    nickname: string;
    group: number;
  };
  payload: unknown;
  clientId: string;
  sentAt: string;
}): Promise<SubmitAttemptResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch('/api/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.ok !== true) {
      return {
        ok: false,
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    return { ok: true };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: '요청 시간 초과' };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : '네트워크 오류',
    };
  }
}

export default function TestPage() {
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [result, setResult] = useState<TestResultSummary | null>(null);

  const handleRunLoadTest = async () => {
    if (isRunning) return;

    setIsRunning(true);
    setResult(null);

    const startTime = performance.now();
    const sentAt = new Date().toISOString();

    // 가짜 학생 24명(반 99, 번호 1~24, 닉네임 '테스트01'~'테스트24') x 3종 = 총 72건 생성
    const requests: Promise<SubmitAttemptResult>[] = [];

    for (let num = 1; num <= 24; num++) {
      const padded = String(num).padStart(2, '0');
      const nickname = `테스트${padded}`;
      const group = ((num - 1) % 6) + 1;

      const studentInfo = {
        class: 99,
        number: num,
        classNum: 99,
        studentNum: num,
        nickname,
        group,
      };

      // 1) student 1건
      requests.push(
        postToSubmitApi({
          type: 'student',
          student: studentInfo,
          payload: studentInfo,
          clientId: generateClientId(),
          sentAt,
        })
      );

      // 2) lab1-coin experiment 1건 (1000번 무작위 시행)
      requests.push(
        postToSubmitApi({
          type: 'experiment',
          student: studentInfo,
          payload: createRandomCoinExperiment(),
          clientId: generateClientId(),
          sentAt,
        })
      );

      // 3) explanation 1건
      requests.push(
        postToSubmitApi({
          type: 'explanation',
          student: studentInfo,
          payload: {
            lab: 'lab1-coin',
            lesson: 1,
            text: `시행 횟수가 많아질수록 앞면이 나오는 비율은 50%에 가까워집니다. (${nickname} 동시 제출 테스트)`,
          },
          clientId: generateClientId(),
          sentAt,
        })
      );
    }

    const responses = await Promise.all(requests);
    const elapsedSeconds = ((performance.now() - startTime) / 1000).toFixed(2);

    const successCount = responses.filter((r) => r.ok).length;
    const failedResponses = responses.filter((r) => !r.ok);
    const uniqueErrors = Array.from(
      new Set(failedResponses.map((r) => r.error || '알 수 없는 오류'))
    );

    setResult({
      total: requests.length,
      successCount,
      failureCount: failedResponses.length,
      elapsedSeconds,
      errors: uniqueErrors,
    });
    setIsRunning(false);
  };

  return (
    <main className="min-h-screen w-full bg-slate-50 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* 상단 안내 카드 */}
        <section className="bg-white rounded-3xl p-6 sm:p-8 border border-blue-100 shadow-sm space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-orange-100 text-orange-700 text-sm font-bold rounded-full">
            수업 전 사전 점검 도구
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
            동시 제출 시험 도구 (/test)
          </h1>
          <p className="text-lg text-gray-600 leading-relaxed">
            가짜 학생 24명(반 <strong>99</strong>, 번호 1~24, 닉네임{' '}
            <strong>테스트01~테스트24</strong>)이{' '}
            <code>student</code>, <code>lab1-coin experiment</code>(1,000번 무작위 시행),{' '}
            <code>explanation</code> 각 1건씩 총 <strong>72건</strong>을{' '}
            <code>/api/submit</code>으로 동시에 전송합니다.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
            <button
              type="button"
              onClick={handleRunLoadTest}
              disabled={isRunning}
              aria-label="가짜 학생 24명 동시 제출 실행"
              className={`min-h-[48px] h-14 px-8 rounded-2xl font-extrabold text-lg sm:text-xl transition-all shadow-md flex items-center justify-center gap-2.5 focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
                isRunning
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none'
                  : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer active:scale-[0.99]'
              }`}
            >
              {isRunning ? (
                <>
                  <svg
                    className="animate-spin h-5 w-5 text-slate-500"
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
                  <span>72건 동시 제출 중...</span>
                </>
              ) : (
                <span>가짜 학생 24명 동시 제출</span>
              )}
            </button>

            <Link
              href="/plaza"
              aria-label="반 99 학급 데이터 광장 열기"
              className="inline-flex items-center justify-center min-h-[48px] h-14 px-6 bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-lg rounded-2xl shadow-md transition-colors focus:outline-hidden focus-visible:ring-4 focus-visible:ring-orange-300"
            >
              반 99 학급 데이터 광장 열기 →
            </Link>
          </div>
        </section>

        {/* 결과 요약 카드 */}
        {result && (
          <section className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-blue-200 shadow-sm space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-2xl font-extrabold text-gray-900">
                동시 제출 실행 결과 (총 {result.total}건)
              </h2>
              <span className="text-sm font-bold text-gray-500">반 99 테스트</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 text-center">
                <div className="text-base font-bold text-blue-700 mb-1">성공 건수</div>
                <div className="text-4xl font-black text-blue-600">
                  {result.successCount}
                  <span className="text-xl font-bold text-gray-700 ml-1">건</span>
                </div>
              </div>

              <div className="bg-orange-50 border border-orange-200 rounded-2xl p-5 text-center">
                <div className="text-base font-bold text-orange-700 mb-1">실패 건수</div>
                <div className="text-4xl font-black text-orange-500">
                  {result.failureCount}
                  <span className="text-xl font-bold text-gray-700 ml-1">건</span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-center">
                <div className="text-base font-bold text-gray-600 mb-1">걸린 시간</div>
                <div className="text-4xl font-black text-gray-900">
                  {result.elapsedSeconds}
                  <span className="text-xl font-bold text-gray-700 ml-1">초</span>
                </div>
              </div>
            </div>

            {result.errors.length > 0 && (
              <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 space-y-1 text-base text-orange-800">
                <div className="font-extrabold">실패 사유 목록:</div>
                <ul className="list-disc list-inside space-y-0.5">
                  {result.errors.map((err, idx) => (
                    <li key={`err-${idx}`}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-base text-gray-600">
              데이터 확인 후 구글 시트의 <code>deleteTestData()</code>를 실행하면 반 99
              행이 모두 삭제됩니다.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
