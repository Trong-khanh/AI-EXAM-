// Class Tailwind dùng chung để các trang có cùng kiểu nút, thẻ, ô nhập và nhãn.

const buttonBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed disabled:opacity-50";

export const button = {
  primary: `${buttonBase} bg-emerald-700 text-white hover:bg-emerald-800 active:bg-emerald-900`,
  secondary: `${buttonBase} border border-line bg-surface text-foreground hover:bg-subtle`,
  danger: `${buttonBase} border border-red-300 bg-surface text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40`,
  ghost: `${buttonBase} text-muted hover:bg-subtle hover:text-foreground`,
};

export const card = "rounded-xl border border-line bg-surface shadow-sm";

// text-base (16px) để Safari trên iPhone không tự phóng to khi chạm vào ô nhập.
export const input =
  "w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-base text-foreground placeholder:text-muted focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/25 focus:outline-none disabled:opacity-60";

export const label = "flex flex-col gap-1.5 text-sm font-medium";

export type Tone = "neutral" | "success" | "warning" | "danger" | "info";

export const badge: Record<Tone, string> = {
  neutral:
    "inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-0.5 text-xs font-medium text-muted",
  success:
    "inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  warning:
    "inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  danger:
    "inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300",
  info: "inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-950 dark:text-sky-300",
};

export const alert: Record<"success" | "danger" | "warning", string> = {
  success:
    "rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  danger:
    "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/60 dark:text-red-300",
  warning:
    "rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
};

export const pageMain =
  "mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-6 pb-10";
