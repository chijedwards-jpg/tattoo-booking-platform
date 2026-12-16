"use client";

import { useState } from "react";
import { GhostButton, PrimaryButton } from "../ui";

export function SubscribeButton({
  label,
  interval = "month",
  quiet = false,
}: {
  label: string;
  interval?: "month" | "year";
  quiet?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interval }),
      });
      const body = await res.json().catch(() => ({}));
      // Already has a plan (say, a declined card): fix that one instead of
      // starting a second, which would bill twice.
      if (res.status === 409 && body.fixPayment) {
        const fix = await fetch("/api/billing/fix-payment", { method: "POST" });
        const fixBody = await fix.json().catch(() => ({}));
        if (fix.ok && fixBody.url) {
          window.location.href = fixBody.url;
          return;
        }
      }
      if (!res.ok || !body.url) throw new Error(body.error ?? "Could not start checkout.");
      window.location.href = body.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setLoading(false);
    }
  }

  return (
    <div>
      {quiet ? (
        <GhostButton onClick={handleClick} disabled={loading}>
          {loading ? "Redirecting…" : label}
        </GhostButton>
      ) : (
        <PrimaryButton onClick={handleClick} disabled={loading}>
          {loading ? "Redirecting…" : label}
        </PrimaryButton>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-ink-red">{error}</p>}
    </div>
  );
}
