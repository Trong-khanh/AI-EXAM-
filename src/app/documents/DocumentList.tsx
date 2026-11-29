import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUserId } from "@/server/auth/current-user";
import { listDocuments } from "@/server/documents/list-documents";

const STATUS_LABEL: Record<string, string> = {
  uploaded: "Đã tải lên",
  extracting: "Đang trích xuất",
  parsing: "Đang tách câu hỏi",
  ready: "Sẵn sàng",
  failed: "Lỗi",
};

const KIND_LABEL: Record<string, string> = {
  exam: "Đề thi",
  answer_key: "Đáp án",
  other: "Khác",
};

export async function DocumentList() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");
  const docs = await listDocuments(userId);

  if (docs.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        Chưa có tài liệu nào. Hãy tải lên đề đầu tiên.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b">
          <tr>
            <th className="py-2">Tên file</th>
            <th>Loại</th>
            <th>Dung lượng</th>
            <th>Trạng thái</th>
            <th>Ngày tải</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((doc) => (
            <tr key={doc.id} className="border-b align-top">
              <td className="py-2 pr-3 break-all">
                <Link
                  href={`/documents/${doc.id}/review`}
                  className="underline"
                >
                  {doc.originalName}
                </Link>
              </td>
              <td>{KIND_LABEL[doc.kind] ?? doc.kind}</td>
              <td>{(doc.sizeBytes / 1024 / 1024).toFixed(2)} MB</td>
              <td>
                {STATUS_LABEL[doc.status] ?? doc.status}
                {doc.error && (
                  <p className="text-xs text-red-600">{doc.error}</p>
                )}
              </td>
              <td>{doc.createdAt.toLocaleString("vi-VN")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
