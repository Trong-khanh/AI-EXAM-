"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { alert, button, input, label } from "@/components/ui";

export function LoginForm() {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus("loading");
    setMessage("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setStatus("error");
        setMessage(body?.error ?? "Đăng nhập thất bại.");
        return;
      }
      router.replace("/documents");
      router.refresh();
    } catch {
      setStatus("error");
      setMessage("Không kết nối được máy chủ. Thử lại sau.");
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-4">
      <label className={label}>
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          className={input}
        />
      </label>
      <label className={label}>
        Mật khẩu
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className={input}
        />
      </label>
      {message && (
        <p role="alert" className={alert.danger}>
          {message}
        </p>
      )}
      <button
        type="submit"
        disabled={status === "loading"}
        className={`${button.primary} w-full`}
      >
        {status === "loading" ? "Đang đăng nhập..." : "Đăng nhập"}
      </button>
    </form>
  );
}
