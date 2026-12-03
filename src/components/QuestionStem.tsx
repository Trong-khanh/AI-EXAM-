import { splitStem } from "@/lib/passage";

// Đoạn văn dùng chung nằm trong khung riêng, thu gọn được và cuộn trong khung,
// để câu hỏi và các lựa chọn vẫn nằm gần nhau trên màn hình điện thoại.
export function QuestionStem({
  stem,
  passageOpen = true,
}: {
  stem: string;
  passageOpen?: boolean;
}) {
  const { passage, question } = splitStem(stem);
  return (
    <div className="flex flex-col gap-3">
      {passage && (
        <details
          open={passageOpen}
          className="group rounded-lg border border-line bg-subtle/60 [&_summary::-webkit-details-marker]:hidden"
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium">
            Đoạn văn
            <span aria-hidden className="text-muted group-open:rotate-180">
              ▾
            </span>
          </summary>
          <p className="max-h-80 overflow-y-auto border-t border-line px-3 py-3 text-sm leading-relaxed whitespace-pre-wrap">
            {passage}
          </p>
        </details>
      )}
      <p className="text-base leading-relaxed whitespace-pre-wrap">
        {question}
      </p>
    </div>
  );
}
