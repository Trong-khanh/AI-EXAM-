import { Suspense } from "react";
import { LoginForm } from "./LoginForm";
import { RedirectIfSignedIn } from "./RedirectIfSignedIn";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 p-4">
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
      <h1 className="text-2xl font-semibold">Đăng nhập</h1>
      <LoginForm />
    </main>
  );
}
