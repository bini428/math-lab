'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { getPendingQueue, processPendingQueue } from '@/lib/api';

const EMPTY_SUBSCRIBE = () => () => {};

function subscribePendingQueue(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('pendingQueueUpdated', callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener('pendingQueueUpdated', callback);
    window.removeEventListener('storage', callback);
  };
}

function getQueueCountSnapshot(): number {
  return getPendingQueue().length;
}

function getServerQueueCountSnapshot(): number {
  return 0;
}

/**
 * 저장 대기열 공통 배지 컴포넌트 (PendingQueueBadge)
 * 
 * - 실패한 요청(네트워크 오류, 타임아웃, ok: false)이 있을 때 화면 오른쪽 아래에 표시됩니다.
 * - 배지 문구: "저장 대기 중 N건 · 인터넷이 연결되면 자동으로 다시 보내요"
 * - 화면을 열 때, 30초마다, 브라우저가 온라인으로 복귀할 때 대기열을 다시 전송합니다.
 * - 성공 시 대기열에서 제거되며 대기 건수가 0건이 되면 배지가 사라집니다.
 */
export default function PendingQueueBadge() {
  const isClient = useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false
  );

  const queueCount = useSyncExternalStore(
    subscribePendingQueue,
    getQueueCountSnapshot,
    getServerQueueCountSnapshot
  );

  useEffect(() => {
    if (!isClient) return;

    // 1. 화면을 열 때 대기열 재전송 시도
    void processPendingQueue();

    // 2. 30초마다 대기열 재전송
    const intervalId = setInterval(() => {
      void processPendingQueue();
    }, 30000);

    // 3. 브라우저가 다시 온라인이 될 때 대기열 재전송
    const handleOnline = () => {
      void processPendingQueue();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
    };
  }, [isClient]);

  // 마운트 전이거나 대기 중인 항목이 없을 때는 렌더링하지 않음
  if (!isClient || queueCount <= 0) {
    return null;
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label={`저장 대기 중 ${queueCount}건`}
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 sm:max-w-md bg-orange-500 text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-orange-400 font-bold text-base sm:text-lg transition-all"
    >
      <span className="text-2xl shrink-0 animate-pulse" aria-hidden="true">
        📡
      </span>
      <p className="leading-snug">
        저장 대기 중{' '}
        <span className="underline underline-offset-4 decoration-2 font-extrabold text-white">
          {queueCount}건
        </span>{' '}
        · 인터넷이 연결되면 자동으로 다시 보내요
      </p>
    </aside>
  );
}
