"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { button } from "./ui";

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      // Dù gọi API lỗi vẫn đưa về trang đăng nhập; trang đó tự kiểm tra lại phiên.
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={logout}
      disabled={busy}
      // px của button.ghost đứng sau px thường trong CSS, nên chỉ ghi đè được bằng biến thể max-sm.
      className={`${button.ghost} whitespace-nowrap max-sm:px-2`}
    >
      Đăng xuất
    </button>
  );
}
