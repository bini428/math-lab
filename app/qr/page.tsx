'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';

const EMPTY_SUBSCRIBE = () => () => {};

export default function QrPage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [qrError, setQrError] = useState<boolean>(false);

  // Hydration 오류 없이 현재 접속한 사이트의 입장 화면 주소(origin) 읽기
  const entryUrl = useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => window.location.origin,
    () => ''
  );

  // QR 코드 캔버스 렌더링
  useEffect(() => {
    if (!entryUrl || !canvasRef.current) return;

    QRCode.toCanvas(
      canvasRef.current,
      entryUrl,
      {
        width: 360,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      },
      (err) => {
        if (err) {
          console.error('QR 코드 생성 실패:', err);
          setQrError(true);
        }
      }
    );
  }, [entryUrl]);

  // 주소 복사 (아이패드 사파리 호환 fallback 포함)
  const handleCopyUrl = async () => {
    if (!entryUrl) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(entryUrl);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = entryUrl;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('주소 복사 실패:', err);
    }
  };

  return (
    <main className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-xl border-2 border-blue-100 p-6 sm:p-10 text-center space-y-6">
        {/* 상단 안내 */}
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-4 py-1.5 bg-blue-100 text-blue-700 text-sm sm:text-base font-bold rounded-full">
            📷 학생 접속용 안내
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
            확률 탐구 실험실 입장하기
          </h1>
          <p className="text-lg text-gray-600 font-medium">
            태블릿이나 스마트폰 카메라로 아래 QR 코드를 비추면 바로 입장할 수 있어요.
          </p>
        </div>

        {/* 큰 QR 코드 카드 */}
        <div className="flex flex-col items-center justify-center bg-slate-50 border-2 border-slate-200 rounded-3xl p-6 sm:p-8">
          {qrError ? (
            <p className="text-lg font-bold text-orange-600 py-16">
              QR 코드를 생성하지 못했습니다. 아래 주소를 직접 입력해 주세요.
            </p>
          ) : (
            <div className="bg-white p-4 sm:p-5 rounded-2xl shadow-sm border border-slate-200 flex items-center justify-center">
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={
                  entryUrl
                    ? `확률 탐구 실험실 입장 주소 ${entryUrl} QR 코드`
                    : '확률 탐구 실험실 입장 QR 코드'
                }
                className="w-64 h-64 sm:w-80 sm:h-80 md:w-[360px] md:h-[360px]"
              />
            </div>
          )}
        </div>

        {/* 아래 큰 글씨 주소 표시 */}
        <div className="bg-blue-50/80 border-2 border-blue-200 rounded-2xl p-5 sm:p-6 space-y-2">
          <p className="text-sm sm:text-base font-bold text-blue-700">
            직접 주소를 입력할 때는 아래 주소를 적어 주세요
          </p>
          <p
            aria-label="접속 사이트 주소"
            className="text-2xl sm:text-3xl md:text-4xl font-black text-blue-700 tracking-tight break-all select-all"
          >
            {entryUrl || '주소 불러오는 중...'}
          </p>
        </div>

        {/* 하단 버튼 */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleCopyUrl}
            disabled={!entryUrl}
            aria-label="입장 화면 주소 복사하기"
            className="min-h-[48px] h-14 px-7 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-extrabold text-lg rounded-2xl transition-all shadow-md cursor-pointer focus:outline-hidden focus:ring-4 focus:ring-blue-300"
          >
            {copied ? '✓ 주소가 복사되었어요' : '📋 주소 복사하기'}
          </button>

          <Link
            href="/"
            aria-label="입장 화면으로 이동"
            className="inline-flex items-center justify-center min-h-[48px] h-14 px-7 bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-lg rounded-2xl transition-all shadow-md focus:outline-hidden focus:ring-4 focus:ring-orange-300"
          >
            입장 화면으로 이동 →
          </Link>
        </div>
      </div>
    </main>
  );
}
