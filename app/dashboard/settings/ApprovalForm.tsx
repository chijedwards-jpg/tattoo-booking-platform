"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * "Approve every estimate": off by default, since instant prices are the
 * point of the site. On, every request waits for the artist's OK before the
 * client sees a price or can book.
 */
export function ApprovalForm({ initial }: { initial: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setOn(next);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/approval", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requireApprovalForAll: next }),
      });
      if (!res.ok) throw new Error("Couldn't save.");
      router.refresh();
    } catch (err) {
      setOn(!next);
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div id="approval" className="rounded-2xl border border-line bg-card p-5">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={on} disabled={saving} onChange={(e) => toggle(e.target.checked)} className="mt-1" />
        <span>
          <span className="block text-sm font-medium text-ink">Approve every estimate before the client sees it</span>
          <span className="block text-sm text-grey">
            Off: clients get an instant price, and simple requests can book right away. On: every request waits in
            Submissions for you to approve or change the price, and the client hears back once you do.
          </span>
        </span>
      </label>
      {error && <p role="alert" className="mt-2 text-xs text-ink-red">{error}</p>}
    </div>
  );
}
