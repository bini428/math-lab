import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_TYPES = ['student', 'experiment', 'explanation'] as const;

export async function POST(req: NextRequest) {
  try {
    // 1. 서버 환경 변수에서 SHEET_URL 읽기 (클라이언트에 절대 노출 금지)
    const sheetUrl = process.env.SHEET_URL?.trim();

    if (!sheetUrl) {
      return NextResponse.json(
        { ok: false, error: 'SHEET_URL이 설정되지 않았어요' },
        { status: 500 }
      );
    }

    // 2. 요청 본문 파싱
    const body = await req.json().catch(() => null);

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: '유효한 JSON 요청이 아닙니다.' },
        { status: 400 }
      );
    }

    const { type, student, payload, clientId, sentAt } = body;

    // 3. type 유효성 검사 ('student' | 'experiment' | 'explanation')
    if (!type || !ALLOWED_TYPES.includes(type)) {
      return NextResponse.json(
        {
          ok: false,
          error: "type은 'student', 'experiment', 'explanation' 중 하나여야 합니다.",
        },
        { status: 400 }
      );
    }

    // 4. 10초 타임아웃 컨트롤러 설정
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      // 5. Google Apps Script Web App으로 동일 내용 JSON 전송
      const googleRes = await fetch(sheetUrl, {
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
        redirect: 'follow',
      });

      clearTimeout(timeoutId);

      // Apps Script의 응답 JSON을 그대로 클라이언트에 전달
      const responseData = await googleRes.json();
      return NextResponse.json(responseData);
    } catch (fetchError: unknown) {
      clearTimeout(timeoutId);

      if (fetchError instanceof Error && fetchError.name === 'AbortError') {
        return NextResponse.json(
          { ok: false, error: '10초 안에 응답이 없어 저장에 실패했습니다.' },
          { status: 504 }
        );
      }

      console.error('Google Sheets Apps Script 전송 실패:', fetchError);
      return NextResponse.json(
        {
          ok: false,
          error:
            fetchError instanceof Error
              ? fetchError.message
              : '구글 시트 전송 중 오류가 발생했습니다.',
        },
        { status: 502 }
      );
    }
  } catch (err: unknown) {
    console.error('API /api/submit 내부 오류:', err);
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
