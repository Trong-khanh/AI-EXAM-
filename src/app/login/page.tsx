import { Suspense } from "react";
import { card } from "@/components/ui";
import { LoginForm } from "./LoginForm";
import { RedirectIfSignedIn } from "./RedirectIfSignedIn";

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <span
            aria-hidden
            className="grid size-12 place-items-center rounded-xl bg-emerald-700 text-xl font-bold text-white"
          >
            Ô
          </span>
          <div>
            <h1 className="text-2xl font-semibold">Ôn thi THPT</h1>
            <p className="mt-1 text-sm text-muted">
              Đăng nhập để tiếp tục ôn luyện.
            </p>
          </div>
        </div>
        <div className={`${card} p-6`}>
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
