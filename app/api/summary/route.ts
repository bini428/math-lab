import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const sheetUrl = process.env.SHEET_URL?.trim();

    if (!sheetUrl) {
      return NextResponse.json(
        { ok: false, error: 'SHEET_URL이 설정되지 않았어요' },
        { status: 500 }
      );
    }

    const { searchParams } = new URL(req.url);
    const classNo =
      searchParams.get('class') ||
      searchParams.get('classNo') ||
      searchParams.get('classNum');

    if (!classNo) {
      return NextResponse.json(
        { ok: false, error: '반(class) 번호가 필요합니다.' },
        { status: 400 }
      );
    }

    // SHEET_URL에 쿼리 파라미터 구성
    const separator = sheetUrl.includes('?') ? '&' : '?';
    const targetUrl = `${sheetUrl}${separator}action=summary&class=${encodeURIComponent(classNo)}`;

    // 10초 타임아웃 컨트롤러
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(targetUrl, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
        redirect: 'follow',
      });

      clearTimeout(timeoutId);

      const data = await response.json();

      return NextResponse.json(data, {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        },
      });
    } catch (fetchError: unknown) {
      clearTimeout(timeoutId);

      if (fetchError instanceof Error && fetchError.name === 'AbortError') {
        return NextResponse.json(
          { ok: false, error: '10초 안에 구글 시트 응답이 없어 조회를 실패했습니다.' },
          { status: 504 }
        );
      }

      console.error('Google Sheets summary 요청 실패:', fetchError);
      return NextResponse.json(
        {
          ok: false,
          error:
            fetchError instanceof Error
              ? fetchError.message
              : '학급 데이터를 불러오는 중 오류가 발생했습니다.',
        },
        { status: 502 }
      );
    }
  } catch (err: unknown) {
    console.error('API /api/summary 내부 오류:', err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : '서버 내부 처리 중 오류가 발생했습니다.',
      },
      { status: 500 }
    );
  }
}
