import type { Metadata } from 'next';
import './globals.css';
import PendingQueueBadge from '@/components/PendingQueueBadge';

export const metadata: Metadata = {
  title: '확률 탐구 실험실 | 중학교 2학년 수학',
  description: '직접 실험하며 배우는 1차시 확률 탐구 웹앱',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-full flex flex-col bg-slate-50 text-gray-900 font-sans text-lg selection:bg-blue-100 selection:text-blue-900">
        {children}
        <PendingQueueBadge />
      </body>
    </html>
  );
}
