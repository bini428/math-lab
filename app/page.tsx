'use client';

import React, { useState, useMemo, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { getStudent, setStudent, clearAllStudentData, StudentInfo } from '@/lib/student';
import { submitData } from '@/lib/api';

const EMPTY_SUBSCRIBE = () => () => {};

export default function EntryPage() {
  const router = useRouter();

  const isMounted = useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false
  );

  // 기존 저장된 학생 정보 (초기화 버튼으로 지웠는지 추적)
  const [hasResetStudent, setHasResetStudent] = useState<boolean>(false);
  const savedStudent: StudentInfo | null = useMemo(
    () => (isMounted && !hasResetStudent ? getStudent() : null),
    [isMounted, hasResetStudent]
  );

  // 신규 폼 상태
  const [classNum, setClassNum] = useState<string>('');
  const [studentNum, setStudentNum] = useState<string>('');
  const [nickname, setNickname] = useState<string>('');
  const [group, setGroup] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // 이어서 하기 핸들러
  const handleResume = () => {
    router.push('/menu');
  };

  // 다른 학생으로 입장 핸들러: 학생 정보 및 실험 진행 상황 모두 삭제
  const handleResetAndNewEntry = () => {
    clearAllStudentData();
    setHasResetStudent(true);
    setClassNum('');
    setStudentNum('');
    setNickname('');
    setGroup('');
  };

  // 유효성 검사: 네 항목 모두 입력 & 닉네임 2~8자
  const trimmedNickname = nickname.trim();
  const isNicknameValid = trimmedNickname.length >= 2 && trimmedNickname.length <= 8;
  const isFormValid =
    classNum !== '' &&
    studentNum !== '' &&
    group !== '' &&
    isNicknameValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid || isSubmitting) return;

    setIsSubmitting(true);

    const studentInfo: StudentInfo = {
      grade: 2,
      classNum: Number(classNum),
      studentNum: Number(studentNum),
      nickname: trimmedNickname,
      group: Number(group),
      joinedAt: new Date().toISOString(),
    };

    try {
      // 1. localStorage에 학생 정보 저장
      setStudent(studentInfo);

      // 2. 서버 전송 단일 함수 호출 (규칙 7)
      await submitData('student', studentInfo);

      // 3. 메인 메뉴로 이동
      router.push('/menu');
    } catch (error) {
      console.error('입장 처리 중 오류 발생:', error);
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-6 md:p-10 bg-gradient-to-b from-blue-50 via-slate-50 to-blue-100/50">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-xl border border-blue-100 p-6 sm:p-10 transition-all">
        {/* 상단 라벨 및 타이틀 */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-blue-100 text-blue-700 text-base font-semibold rounded-full mb-3">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
            중학교 2학년 수학
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight mb-2">
            확률 탐구 실험실
          </h1>
          <p className="text-lg sm:text-xl text-gray-600 font-medium">
            직접 실험하며 확률을 알아봐요
          </p>
        </div>

        {/* 1. 이미 저장된 학생 정보가 있는 경우: 이어서 하기 vs 다른 학생으로 입장 */}
        {isMounted && savedStudent ? (
          <div className="space-y-6">
            <div className="bg-blue-50/70 border-2 border-blue-200 rounded-3xl p-6 sm:p-7 text-center">
              <span className="inline-block px-3 py-1 bg-blue-600 text-white text-sm font-bold rounded-full mb-3">
                저장된 학습 정보 확인
              </span>
              <p className="text-2xl sm:text-3xl font-extrabold text-gray-900 mb-1">
                <span className="text-blue-600">{savedStudent.nickname}</span> 님
              </p>
              <p className="text-base sm:text-lg text-gray-600 font-medium">
                {savedStudent.classNum}반 {savedStudent.studentNum}번 ({savedStudent.group}모둠)
              </p>
              <p className="mt-3 text-sm text-gray-500">
                이전에 진행하던 실험과 탐구 내용이 기기에 보관되어 있습니다.
              </p>
            </div>

            <div className="flex flex-col gap-3.5">
              {/* OO님, 이어서 하기 버튼 */}
              <button
                type="button"
                onClick={handleResume}
                aria-label={`${savedStudent.nickname}님, 이어서 하기`}
                className="w-full min-h-[48px] h-14 flex items-center justify-center text-lg sm:text-xl font-bold rounded-2xl bg-blue-600 hover:bg-blue-700 text-white transition-all shadow-md active:scale-[0.99] cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
              >
                {savedStudent.nickname}님, 이어서 하기 →
              </button>

              {/* 다른 학생으로 입장 버튼 */}
              <button
                type="button"
                onClick={handleResetAndNewEntry}
                aria-label="다른 학생으로 입장하기 (기존 정보 삭제)"
                className="w-full min-h-[48px] h-12 flex items-center justify-center text-base sm:text-lg font-bold rounded-2xl border-2 border-slate-300 hover:border-slate-400 bg-white hover:bg-slate-50 text-gray-700 transition-all active:scale-[0.99] cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
              >
                다른 학생으로 입장
              </button>
            </div>
          </div>
        ) : (
          /* 2. 신규 학생 정보 입력 폼 */
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* 반 & 번호 드롭다운 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* 반 선택 */}
              <div>
                <label
                  htmlFor="classNum"
                  className="block text-lg font-bold text-gray-800 mb-2"
                >
                  반 <span className="text-orange-500">*</span>
                </label>
                <select
                  id="classNum"
                  aria-label="반 선택"
                  value={classNum}
                  onChange={(e) => setClassNum(e.target.value)}
                  className="w-full min-h-[48px] px-4 py-2.5 text-lg bg-slate-50 border-2 border-slate-200 rounded-2xl text-gray-900 focus:outline-hidden focus:border-blue-600 focus:ring-4 focus:ring-blue-100 focus:bg-white transition-all cursor-pointer"
                >
                  <option value="">반을 선택하세요</option>
                  {Array.from({ length: 6 }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={num}>
                      {num}반
                    </option>
                  ))}
                </select>
              </div>

              {/* 번호 선택 */}
              <div>
                <label
                  htmlFor="studentNum"
                  className="block text-lg font-bold text-gray-800 mb-2"
                >
                  번호 <span className="text-orange-500">*</span>
                </label>
                <select
                  id="studentNum"
                  aria-label="번호 선택"
                  value={studentNum}
                  onChange={(e) => setStudentNum(e.target.value)}
                  className="w-full min-h-[48px] px-4 py-2.5 text-lg bg-slate-50 border-2 border-slate-200 rounded-2xl text-gray-900 focus:outline-hidden focus:border-blue-600 focus:ring-4 focus:ring-blue-100 focus:bg-white transition-all cursor-pointer"
                >
                  <option value="">번호를 선택하세요</option>
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={num}>
                      {num}번
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 모둠 선택 */}
            <div>
              <label
                htmlFor="group"
                className="block text-lg font-bold text-gray-800 mb-2"
              >
                모둠 <span className="text-orange-500">*</span>
              </label>
              <select
                id="group"
                aria-label="모둠 선택"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="w-full min-h-[48px] px-4 py-2.5 text-lg bg-slate-50 border-2 border-slate-200 rounded-2xl text-gray-900 focus:outline-hidden focus:border-blue-600 focus:ring-4 focus:ring-blue-100 focus:bg-white transition-all cursor-pointer"
              >
                <option value="">모둠을 선택하세요</option>
                {Array.from({ length: 6 }, (_, i) => i + 1).map((num) => (
                  <option key={num} value={num}>
                    {num}모둠
                  </option>
                ))}
              </select>
            </div>

            {/* 닉네임 입력 (2~8자) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <label
                  htmlFor="nickname"
                  className="block text-lg font-bold text-gray-800"
                >
                  닉네임 <span className="text-orange-500">*</span>
                </label>
                <span className="text-sm font-medium text-gray-500">
                  (2~8자 한글/영문/숫자)
                </span>
              </div>
              <input
                id="nickname"
                type="text"
                aria-label="닉네임 입력 (2자에서 8자)"
                value={nickname}
                maxLength={8}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="멋진 닉네임을 입력해줘"
                className="w-full min-h-[48px] px-4 py-2.5 text-lg bg-slate-50 border-2 border-slate-200 rounded-2xl text-gray-900 placeholder:text-gray-400 focus:outline-hidden focus:border-blue-600 focus:ring-4 focus:ring-blue-100 focus:bg-white transition-all"
              />
              {nickname.length > 0 && !isNicknameValid && (
                <p className="mt-1.5 text-sm text-orange-600 font-medium">
                  닉네임은 2자 이상 8자 이하로 입력해 주세요.
                </p>
              )}
            </div>

            {/* 개인정보 안내 박스 (규칙 5) */}
            <div className="bg-blue-50/70 border border-blue-100 rounded-2xl p-4 text-sm sm:text-base text-blue-900 flex items-start gap-2.5">
              <span className="text-blue-600 font-bold shrink-0">🔒</span>
              <p className="leading-snug">
                학생 여러분의 소중한 개인정보 보호를 위해 <strong>실제 이름은 입력받지 않습니다.</strong>
              </p>
            </div>

            {/* 입장하기 버튼 */}
            <button
              type="submit"
              disabled={!isFormValid || isSubmitting || !isMounted}
              aria-label="실험실 입장하기"
              className={`w-full min-h-[48px] h-14 flex items-center justify-center text-lg sm:text-xl font-bold rounded-2xl transition-all shadow-md active:scale-[0.99] focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300 ${
                isFormValid && !isSubmitting && isMounted
                  ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shadow-blue-500/25'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
              }`}
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <svg
                    className="animate-spin h-5 w-5 text-white"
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
                  저장 중...
                </span>
              ) : isFormValid ? (
                '실험실 입장하기 →'
              ) : (
                '모든 항목을 입력해 주세요'
              )}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
