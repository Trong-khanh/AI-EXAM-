import type { ReportState, ReportView } from "@/server/analysis/report";

// Trạng thái báo cáo dạng gửi được cho client: ngày giờ đổi sang chuỗi ISO, giống hệt khi đi qua JSON của API.
export type ClientReport = Omit<
  ReportView,
  "createdAt" | "periodStart" | "periodEnd"
> & {
  createdAt: string;
  periodStart: string;
  periodEnd: string;
};

export type ClientReportState = Omit<ReportState, "report"> & {
  report: ClientReport | null;
};

export function toClientReportState(state: ReportState): ClientReportState {
  const { report } = state;
  return {
    ...state,
    report: report && {
      ...report,
      createdAt: report.createdAt.toISOString(),
      periodStart: report.periodStart.toISOString(),
      periodEnd: report.periodEnd.toISOString(),
    },
  };
}
