/**
 * 데이터 전송 모듈 (lib/api.ts)
 * 
 * 모든 서버 데이터 전송은 submitData 단일 함수를 통해서만 수행합니다.
 * /api/submit 엔드포인트를 호출하며, 학생 정보(lib/student), 고유 전송ID(clientId),
 * 전송 시각(sentAt)을 자동으로 포함하여 전송합니다.
 * 
 * [오프라인 및 실패 재전송 큐]
 * - 네트워크 오류, 10초 타임아웃, 응답 ok: false 시 실패로 처리
 * - 실패한 요청은 localStorage의 'pendingQueue'에 저장
 * - 화면 마운트 시, 30초 주기, 온라인 복구 시 자동 재전송
 */

import { getStudent, StudentInfo } from './student';

export type SubmissionType = 'student' | 'experiment' | 'explanation';

export interface SubmitResponse {
  ok: boolean;
  message?: string;
  error?: string;
  note?: string;
}

export interface PendingQueueItem {
  id: string;
  type: SubmissionType;
  student: Record<string, unknown> | null;
  payload: unknown;
  clientId: string;
  sentAt: string;
}

export const PENDING_QUEUE_KEY = 'pendingQueue';

/**
 * 전송 ID(clientId) 생성 함수
 * crypto.randomUUID()를 우선 사용하고, 지원되지 않을 경우 시각+난수로 대체합니다.
 */
export function generateClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // crypto.randomUUID 실패 시 아래 fallback 사용
    }
  }
  return `client_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

/**
 * 대기열(pendingQueue) 목록 조회
 */
export function getPendingQueue(): PendingQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingQueueItem[]) : [];
  } catch (error) {
    console.error('Failed to read pendingQueue from localStorage:', error);
    return [];
  }
}

/**
 * 대기열(pendingQueue) 저장 및 변경 이벤트 알림
 */
export function savePendingQueue(queue: PendingQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(queue));
    // 동일 창 및 타 컴포넌트 즉각 갱신용 커스텀 이벤트 발행
    window.dispatchEvent(
      new CustomEvent('pendingQueueUpdated', { detail: { count: queue.length } })
    );
  } catch (error) {
    console.error('Failed to save pendingQueue to localStorage:', error);
  }
}

/**
 * 대기열에 새 항목 추가 (동일 clientId 중복 방지)
 */
export function addToPendingQueue(item: PendingQueueItem): void {
  const current = getPendingQueue();
  const exists = current.some((q) => q.clientId === item.clientId);
  if (!exists) {
    const next = [...current, item];
    savePendingQueue(next);
  }
}

/**
 * 대기열에서 특정 clientId 항목 제거
 */
export function removePendingQueueItem(clientId: string): void {
  const current = getPendingQueue();
  const next = current.filter((q) => q.clientId !== clientId && q.id !== clientId);
  savePendingQueue(next);
}

// 동시 대기열 처리 방지 락 플래그
let isProcessingQueue = false;

/**
 * 대기열(pendingQueue) 재전송 처리 함수
 * - 화면을 열 때, 30초마다, 브라우저 온라인 복구 시 실행
 * - 성공한 항목은 대기열에서 즉시 삭제
 */
export async function processPendingQueue(): Promise<void> {
  if (typeof window === 'undefined' || isProcessingQueue) return;

  const queue = getPendingQueue();
  if (queue.length === 0) return;

  isProcessingQueue = true;

  try {
    for (const item of queue) {
      let isSuccess = false;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      try {
        const res = await fetch('/api/submit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: item.type,
            student: item.student,
            payload: item.payload,
            clientId: item.clientId,
            sentAt: item.sentAt,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data && data.ok === true) {
            isSuccess = true;
          }
        }
      } catch {
        clearTimeout(timeoutId);
        isSuccess = false;
      }

      if (isSuccess) {
        // 성공 시 대기열에서 삭제
        removePendingQueueItem(item.clientId);
      }
    }
  } catch (err) {
    console.error('Error while processing pendingQueue:', err);
  } finally {
    isProcessingQueue = false;
  }
}

/**
 * 서버 전송 단일 함수 (submitData)
 * 
 * - 네트워크 오류, 10초 타임아웃, 응답 ok: false인 경우 실패로 처리하고 pendingQueue에 보관
 * 
 * @param type 전송 유형 ('student' | 'experiment' | 'explanation')
 * @param payload 각 유형별 데이터 객체
 */
export async function submitData(
  type: SubmissionType,
  payload: unknown
): Promise<SubmitResponse> {
  const sentAt = new Date().toISOString();
  const clientId = generateClientId();

  // 학생 정보 추출
  const savedStudent = getStudent();
  const currentStudent: Partial<StudentInfo> | null =
    savedStudent ||
    (type === 'student' && payload && typeof payload === 'object'
      ? (payload as Partial<StudentInfo>)
      : null);

  const student = currentStudent
    ? {
        class: currentStudent.classNum ?? (currentStudent as Record<string, unknown>).class ?? '',
        number: currentStudent.studentNum ?? (currentStudent as Record<string, unknown>).number ?? '',
        classNum: currentStudent.classNum ?? (currentStudent as Record<string, unknown>).class ?? '',
        studentNum: currentStudent.studentNum ?? (currentStudent as Record<string, unknown>).number ?? '',
        nickname: currentStudent.nickname ?? '',
        group: currentStudent.group ?? '',
      }
    : null;

  const queueItem: PendingQueueItem = {
    id: clientId,
    type,
    student,
    payload,
    clientId,
    sentAt,
  };

  // 10초 타임아웃
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, 10000);

  let isFailed = false;
  let responseData: SubmitResponse | null = null;
  let errorMessage = '';

  try {
    const res = await fetch('/api/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type,
        student,
        payload,
        clientId,
        sentAt,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      isFailed = true;
      const errorJson = await res.json().catch(() => null);
      errorMessage = errorJson?.error || `서버 응답 오류 (상태 코드 ${res.status})`;
      responseData = { ok: false, error: errorMessage };
    } else {
      const data = await res.json().catch(() => null);
      if (!data || data.ok === false) {
        isFailed = true;
        errorMessage = data?.error || '요청 처리에 실패했습니다 (ok: false).';
        responseData = { ok: false, error: errorMessage };
      } else {
        responseData = data;
      }
    }
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    isFailed = true;

    if (err instanceof Error && err.name === 'AbortError') {
      errorMessage = '10초 안에 응답이 없어 저장에 실패했습니다.';
    } else {
      errorMessage =
        err instanceof Error
          ? err.message
          : '네트워크 연결 오류가 발생했습니다.';
    }
    responseData = { ok: false, error: errorMessage };
  }

  // 네트워크 오류, 10초 타임아웃, 또는 응답 ok:false 시 실패로 처리하여 pendingQueue에 저장
  if (isFailed) {
    addToPendingQueue(queueItem);
  } else {
    // 성공 시 대기열에 남은 다른 항목도 함께 재전송 시도
    processPendingQueue();
  }

  return responseData || { ok: false, error: errorMessage };
}

/**
 * 학급 실험 통계 관련 타입 정의
 */
export interface StudentStat {
  nickname: string;
  number: number | string;
  trials: number;
  rate: number;
}

export interface CumulativePoint {
  trials: number;
  rate: number;
}

export interface LabSummary {
  participants: number;
  totalTrials: number;
  totalHits: number;
  classRate: number;
  perStudent: StudentStat[];
  cumulative: CumulativePoint[];
  predictions: number[];
}

export interface ClassSummaryResponse {
  ok: boolean;
  updatedAt: string;
  students: number;
  lab1Coin: LabSummary;
  lab1Dice: LabSummary;
  error?: string;
}

/**
 * 학급 전체 실험 통계 조회 함수 (getSummary)
 * 
 * - GET /api/summary?class={classNo} 엔드포인트 호출
 * - 캐시 없이(no-store), 10초 타임아웃 적용
 * - 실패 시 에러를 throw합니다.
 * 
 * @param classNo 학급 반 번호 (예: 1~6, 99)
 */
export async function getSummary(
  classNo: number | string
): Promise<ClassSummaryResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(`/api/summary?class=${encodeURIComponent(classNo)}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      const errJson = await res.json().catch(() => null);
      throw new Error(
        errJson?.error || `학급 데이터 조회에 실패했습니다. (상태 코드 ${res.status})`
      );
    }

    const data: ClassSummaryResponse = await res.json();
    if (!data || data.ok === false) {
      throw new Error(data?.error || '학급 데이터 조회에 실패했습니다.');
    }

    return data;
  } catch (err: unknown) {
    clearTimeout(timeoutId);

    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('10초 동안 응답이 없어 학급 데이터를 불러오지 못했습니다.');
    }

    if (err instanceof Error) {
      throw err;
    }

    throw new Error('학급 데이터 조회 중 알 수 없는 오류가 발생했습니다.');
  }
}

