import Link from "next/link";
import { LogoutButton } from "./LogoutButton";

type Section = "documents" | "practice";

const LINKS: { section: Section; href: string; label: string }[] = [
  { section: "documents", href: "/documents", label: "Tài liệu" },
  { section: "practice", href: "/practice", label: "Luyện thi" },
];

// Trang tự truyền mục đang mở thay vì đọc URL, để khung trang vẫn prerender tĩnh được.
export function AppHeader({ active }: { active: Section }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur supports-[backdrop-filter]:bg-surface/75">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-2 px-4">
        <Link
          href="/documents"
          className="mr-auto flex items-center gap-2 font-semibold"
        >
          <span
            aria-hidden
            className="grid size-8 place-items-center rounded-lg bg-emerald-700 text-sm font-bold text-white"
          >
            Ô
          </span>
          <span className="hidden sm:inline">Ôn thi THPT</span>
        </Link>
        <nav aria-label="Điều hướng chính" className="flex items-center gap-1">
          {LINKS.map((link) => {
            const isActive = link.section === active;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors ${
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
