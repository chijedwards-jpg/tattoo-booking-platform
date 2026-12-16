"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

export default function DismissNotice({ noticeId }: { noticeId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function dismiss() {
    setBusy(true);
    const res = await fetch(`/api/notices/${noticeId}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) router.refresh();
    else setBusy(false);
  }

  return (
    <button
      type="button"
      onClick={dismiss}
      disabled={busy}
      aria-label="Dismiss this note"
      className="shrink-0 rounded p-1 text-grey hover:text-ink disabled:opacity-50"
    >
      <X size={14} aria-hidden="true" />
    </button>
  );
}
