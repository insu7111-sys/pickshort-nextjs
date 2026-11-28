
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";

const SITE_URL =
  "https://pickshort-nextjs-y3hl.vercel.app/";

const INDEXNOW_KEY =
  "01c49390b1864f3495f1fd1c5d0ab7e1";

const INDEXNOW_ENDPOINT =
  "https://api.indexnow.org/indexnow";

const MAX_URLS = 10000;

export const runtime = "nodejs";

const headers = {
  "Cache-Control": "private, no-store",
};

// IndexNow 저장 상태 조회 API
export async function GET() {
  try {
    const supabase = await createClient();

    // 1. 로그인 확인
    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError || !userData.user) {
      return NextResponse.json(
        {
          success: false,
          message: "로그인이 필요합니다.",
        },
        { status: 401, headers }
      );
    }

    // 2. 관리자 권한 확인
    const { data: adminData, error: adminError } =
      await supabase.rpc("is_admin");

    if (adminError || adminData !== true) {
      return NextResponse.json(
        {
          success: false,
          message: "관리자 권한이 필요합니다.",
        },
        { status: 403, headers }
      );
    }

    // 3. 저장된 IndexNow 상태 조회
    const { data: statusData, error: statusError } =
      await supabase.rpc("indexnow_get_status");

    if (statusError || !statusData) {
      console.error(
        "IndexNow 상태 조회 실패:",
        statusError
      );

      return NextResponse.json(
        {
          success: false,
          message: "IndexNow 상태 조회에 실패했습니다.",
        },
        {
          status:
            statusError?.code === "42501" ? 403 : 500,
          headers,
        }
      );
    }

    return NextResponse.json(
      {
        success: true,
        ...statusData,
        server_time: new Date().toISOString(),
      },
      { status: 200, headers }
    );
  } catch (error) {
    console.error("IndexNow 상태 조회 API 오류:", error);

    return NextResponse.json(
      {
        success: false,
        message: "상태 조회 중 오류가 발생했습니다.",
      },
      { status: 500, headers }
    );
  }
}

// IndexNow 변경 URL 일괄 제출 API
export async function POST(request: NextRequest) {
  try {
    // 1. 동일 출처 요청 확인
    const origin = request.headers.get("origin");

    if (!origin || origin !== request.nextUrl.origin) {
      return NextResponse.json(
        {
          success: false,
          message: "허용되지 않은 요청입니다.",
        },
        { status: 403, headers }
      );
    }

    // 2. 로그인 확인
    const supabase = await createClient();

    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError || !userData.user) {
      return NextResponse.json(
        {
          success: false,
          message: "로그인이 필요합니다.",
        },
        { status: 401, headers }
      );
    }

    // 3. 관리자 권한 확인
    const { data: adminData, error: adminError } =
      await supabase.rpc("is_admin");

    if (adminError || adminData !== true) {
      return NextResponse.json(
        {
          success: false,
          message: "관리자 권한이 필요합니다.",
        },
        { status: 403, headers }
      );
    }

    // 4. 실제 운영 환경 확인
    if (
      process.env.VERCEL_ENV !== "production" ||
      origin !== new URL(SITE_URL).origin
    ) {
      return NextResponse.json(
        {
          success: false,
          skipped: true,
          message:
            "실제 운영 환경에서만 IndexNow 제출이 가능합니다.",
        },
        { status: 403, headers }
      );
    }

    // 5. 상품 변경 기록은 Supabase 트리거에서 처리
    // 중복 버전 증가를 방지하기 위해
    // indexnow_mark_changed를 호출하지 않음

    // 6. 제출 가능 여부 확인 및 잠금
    const { data: claimData, error: claimError } =
      await supabase.rpc("indexnow_claim");

    if (claimError || !claimData) {
      console.error(
        "IndexNow 제출 잠금 실패:",
        claimError
      );

      return NextResponse.json(
        {
          success: false,
          message: "제출 상태 확인에 실패했습니다.",
        },
        { status: 500, headers }
      );
    }

    // 7. 제출할 변경 사항이 없거나 제한된 경우
    if (claimData.claimed !== true) {
      let message = "IndexNow 제출이 보류되었습니다.";

      switch (claimData.reason) {
        case "no_pending":
          message = "제출할 변경 사항이 없습니다.";
          break;

        case "locked":
          message = "이미 IndexNow 제출이 진행 중입니다.";
          break;

        case "rate_limited":
          message =
            "제출 제한 시간이 지나면 재시도할 수 있습니다.";
          break;
      }

      return NextResponse.json(
        {
          success: claimData.reason === "no_pending",
          skipped: true,
          reason: claimData.reason,
          retry_at: claimData.retry_at ?? null,
          message,
        },
        { headers }
      );
    }

    // 8. 잠금 정보 확인
    const lockToken = claimData.lock_token;
    const changeVersion = claimData.change_version;

    if (
      typeof lockToken !== "string" ||
      typeof changeVersion !== "string" ||
      !/^\d+$/.test(changeVersion)
    ) {
      console.error("잘못된 IndexNow 잠금 정보");

      return NextResponse.json(
        {
          success: false,
          message: "제출 잠금 정보가 올바르지 않습니다.",
        },
        { status: 500, headers }
      );
    }

    // 9. 제출할 URL 목록 확인
    const rawUrls: unknown = claimData.urls;
    const siteOrigin = new URL(SITE_URL).origin;

    let urls: string[] = [];
    let submitStatus = 0;
    let submitError: string | null = null;

    try {
      if (
        !Array.isArray(rawUrls) ||
        rawUrls.length === 0
      ) {
        throw new Error(
          "제출할 URL 목록이 올바르지 않습니다."
        );
      }

      const validatedUrls = rawUrls.map(
        (value: unknown): string => {
          if (typeof value !== "string") {
            throw new Error("잘못된 URL 자료형");
          }

          const parsed = new URL(value);

          if (
            parsed.protocol !== "https:" ||
            parsed.origin !== siteOrigin ||
            parsed.username ||
            parsed.password ||
            parsed.hash
          ) {
            throw new Error("허용되지 않은 제출 URL");
          }

          return value;
        }
      );

      // 중복 URL 제거 및 최대 제출 개수 제한
      urls = Array.from(
        new Set(validatedUrls)
      ).slice(0, MAX_URLS);

      // 10. 실제 IndexNow 서버 일괄 제출
      const response = await fetch(
        INDEXNOW_ENDPOINT,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json; charset=utf-8",
          },
          body: JSON.stringify({
            host: new URL(SITE_URL).hostname,
            key: INDEXNOW_KEY,
            keyLocation:
              `${SITE_URL}${INDEXNOW_KEY}.txt`,
            urlList: urls,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        }
      );

      submitStatus = response.status;

      if (
        submitStatus !== 200 &&
        submitStatus !== 202
      ) {
        submitError =
          `HTTP ${response.status}: ${response.statusText}`;
      }
    } catch (error) {
      submitStatus = 0;

      submitError =
        error instanceof Error
          ? error.message
          : "IndexNow 제출 중 오류가 발생했습니다.";
    }

    // 11. 일괄 제출 결과 저장 및 잠금 해제
    const { data: finishData, error: finishError } =
      await supabase.rpc("indexnow_finish_batch", {
        p_lock_token: lockToken,
        p_change_version: changeVersion,
        p_status: submitStatus,
        p_urls: urls,
        p_error: submitError,
      });

    if (
      finishError ||
      !finishData ||
      finishData.finished !== true
    ) {
      console.error(
        "IndexNow 일괄 제출 결과 저장 실패:",
        finishError ?? finishData
      );

      return NextResponse.json(
        {
          success: false,
          status: submitStatus,
          message:
            "IndexNow 제출 결과를 저장하지 못했습니다.",
        },
        { status: 500, headers }
      );
    }

    // 12. 제출 성공
    if (finishData.success === true) {
      return NextResponse.json(
        {
          success: true,
          status: submitStatus,
          pending: finishData.pending,
          change_version: finishData.change_version,
          next_attempt_at: finishData.next_attempt_at,
          submitted_count: urls.length,
          deleted_count: finishData.deleted_count ?? 0,
          queue_count: finishData.queue_count ?? null,
          url: SITE_URL,
          urls,
          message:
            submitStatus === 202
              ? `IndexNow URL ${urls.length}개 접수 완료 (키 검증 대기)`
              : `IndexNow URL ${urls.length}개 제출 완료`,
        },
        { headers }
      );
    }

    // 13. 제출 실패 및 재시도 가능 시간 반환
    return NextResponse.json(
      {
        success: false,
        status: submitStatus,
        pending: finishData.pending,
        change_version: finishData.change_version,
        next_attempt_at: finishData.next_attempt_at,
        submitted_count: urls.length,
        deleted_count: finishData.deleted_count ?? 0,
        queue_count: finishData.queue_count ?? null,
        message:
          submitStatus === 429
            ? "요청 횟수 초과. 30분 후 재시도할 수 있습니다."
            : "IndexNow 제출 실패. 10분 후 재시도할 수 있습니다.",
      },
      {
        status: submitStatus === 429 ? 429 : 502,
        headers,
      }
    );
  } catch (error) {
    console.error("IndexNow API 오류:", error);

    return NextResponse.json(
      {
        success: false,
        message: "IndexNow 요청 처리 중 오류가 발생했습니다.",
      },
      { status: 500, headers }
    );
  }
}
