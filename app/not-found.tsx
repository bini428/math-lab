import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-50 text-center">
      <h2 className="text-3xl font-extrabold text-gray-900 mb-2">
        페이지를 찾을 수 없습니다
      </h2>
      <p className="text-lg text-gray-600 mb-6">
        요청하신 페이지가 존재하지 않거나 이동되었습니다.
      </p>
      <Link
        href="/menu"
        aria-label="메인 메뉴로 가기"
        className="inline-flex items-center justify-center min-h-[48px] px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl text-lg transition-colors focus:outline-hidden focus-visible:ring-4 focus-visible:ring-blue-300"
      >
        메인 메뉴로 가기
      </Link>
    </div>
  );
}
