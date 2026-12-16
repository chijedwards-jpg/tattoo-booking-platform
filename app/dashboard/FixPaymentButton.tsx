"use client";

import { useState } from "react";
import { PrimaryButton } from "../ui";

/** Opens the open bill (or Stripe's billing portal) to fix a declined card. */
export function FixPaymentButton({ label = "Update my card" }: { label?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/fix-payment", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) throw new Error(body.error ?? "Could not open billing.");
      window.location.href = body.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setLoading(false);
    }
  }

  return (
    <div>
      <PrimaryButton onClick={handleClick} disabled={loading}>
        {loading ? "Opening…" : label}
      </PrimaryButton>
      {error && <p role="alert" className="mt-2 text-sm text-ink-red">{error}</p>}
    </div>
  );
}
