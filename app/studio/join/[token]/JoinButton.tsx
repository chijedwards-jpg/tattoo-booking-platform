"use client";

import { useState } from "react";
import { PrimaryButton } from "../../../ui";

export function JoinButton({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/studio/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't join.");
      window.location.href = "/dashboard/studio";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't join.");
      setBusy(false);
    }
  }

  return (
    <div>
      <PrimaryButton onClick={join} disabled={busy}>
        {busy ? "Joining…" : "Join the studio"}
      </PrimaryButton>
      {error && <p role="alert" className="mt-2 text-sm text-ink-red">{error}</p>}
    </div>
  );
}
