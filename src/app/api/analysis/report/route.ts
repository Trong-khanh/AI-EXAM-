import { NextResponse } from "next/server";
import { toClientReportState } from "@/app/analysis/report-state";
import { getEnv } from "@/lib/env";
import {
  ReportRequestError,
  getReportState,
  requestReport,
  type ReportRefusal,
} from "@/server/analysis/report";
import { getSessionUserId } from "@/server/auth/current-user";

const REFUSAL_STATUS: Record<ReportRefusal, number> = {
  no_data: 400,
  busy: 409,
  no_new_data: 409,
  limit: 429,
};

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Cần đăng nhập." }, { status: 401 });
  }

  try {
    const state = await getReportState(userId);
    return NextResponse.json(toClientReportState(state));
  } catch (err) {
    console.error("Lỗi đọc trạng thái báo cáo", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi đọc báo cáo." },
      { status: 500 },
    );
  }
}

export async function POST() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Cần đăng nhập." }, { status: 401 });
  }

  try {
    await requestReport(userId, { dailyLimit: getEnv().AI_DAILY_LIMIT });
    return NextResponse.json({ queued: true }, { status: 202 });
  } catch (err) {
    if (err instanceof ReportRequestError) {
      return NextResponse.json(
        { error: err.message, reason: err.reason },
        { status: REFUSAL_STATUS[err.reason] },
      );
    }
    console.error("Lỗi tạo báo cáo", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi tạo báo cáo." },
      { status: 500 },
    );
  }
}
