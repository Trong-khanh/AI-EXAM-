import Link from "next/link";
import { LogoutButton } from "./LogoutButton";

type Section = "documents" | "practice" | "analysis";

const LINKS: { section: Section; href: string; label: string }[] = [
  { section: "documents", href: "/documents", label: "Tài liệu" },
  { section: "practice", href: "/practice", label: "Luyện thi" },
  { section: "analysis", href: "/analysis", label: "Phân tích" },
];

// Trang tự truyền mục đang mở thay vì đọc URL, để khung trang vẫn prerender tĩnh được.
export function AppHeader({ active }: { active: Section }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur supports-[backdrop-filter]:bg-surface/75">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-1 px-4 sm:gap-2">
        {/* Màn ≤ 380px không đủ chỗ cho logo; logo trỏ cùng chỗ với "Tài liệu" nên ẩn đi không mất đường nào. */}
        <Link
          href="/documents"
          className="mr-auto flex items-center gap-2 font-semibold max-[380px]:hidden"
        >
          <span
            aria-hidden
            className="grid size-8 place-items-center rounded-lg bg-emerald-700 text-sm font-bold text-white"
          >
            Ô
          </span>
          <span className="hidden sm:inline">Ôn thi THPT</span>
        </Link>
        {/* Ba mục và nút đăng xuất chỉ vừa một dòng ở 390px khi thu padding và khoảng cách trên màn nhỏ. */}
        <nav
          aria-label="Điều hướng chính"
          className="ml-auto flex items-center gap-0.5 sm:gap-1"
        >
          {LINKS.map((link) => {
            const isActive = link.section === active;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium whitespace-nowrap transition-colors sm:px-3 ${
                  isActive
                    ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "text-muted hover:bg-subtle hover:text-foreground"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <LogoutButton />
      </div>
    </header>
  );
}
