/**
 * 학생 정보 관리 모듈 (lib/student.ts)
 * 
 * 개인정보 보호 규칙: 이름은 수집하지 않으며 반, 번호, 닉네임, 모둠만 관리합니다.
 * localStorage를 브라우저 환경에서 안전하게 다룹니다.
 */

export interface StudentInfo {
  grade?: string | number; // 학년 (기본 중학교 2학년)
  classNum: string | number; // 반
  studentNum: string | number; // 번호
  nickname: string; // 닉네임
  group: string | number; // 모둠
  joinedAt?: string; // 등록 일시
}

const STORAGE_KEY = 'math_lab_student';

/**
 * 브라우저 환경 여부 확인
 */
function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

/**
 * 저장된 학생 정보 불러오기
 */
export function getStudent(): StudentInfo | null {
  if (!isBrowser()) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StudentInfo;
  } catch (error) {
    console.error('Failed to parse student info from localStorage:', error);
    return null;
  }
}

/**
 * 학생 정보 저장하기
 */
export function setStudent(student: StudentInfo): void {
  if (!isBrowser()) return;
  try {
    const dataWithTime: StudentInfo = {
      ...student,
      joinedAt: student.joinedAt || new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataWithTime));
  } catch (error) {
    console.error('Failed to save student info to localStorage:', error);
  }
}

/**
 * 학생 정보와 모든 실험 진행 상황(localStorage) 삭제하기
 */
export function clearAllStudentData(): void {
  if (!isBrowser()) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.startsWith('lab') ||
          key.startsWith('math_lab') ||
          key === 'submissions' ||
          key === 'pendingQueue' ||
          key.includes('experiment'))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
    window.dispatchEvent(new CustomEvent('pendingQueueUpdated', { detail: { count: 0 } }));
  } catch (error) {
    console.error('Failed to clear all student and experiment data:', error);
  }
}
