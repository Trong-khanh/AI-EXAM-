import type { Tone } from "./ui";

export const DOCUMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  uploaded: { label: "Đã tải lên", tone: "info" },
  extracting: { label: "Đang trích xuất", tone: "warning" },
  parsing: { label: "Đang tách câu và giải đề", tone: "warning" },
  ready: { label: "Sẵn sàng", tone: "success" },
  failed: { label: "Lỗi", tone: "danger" },
};

export function documentStatus(status: string): { label: string; tone: Tone } {
  return DOCUMENT_STATUS[status] ?? { label: status, tone: "neutral" };
}
