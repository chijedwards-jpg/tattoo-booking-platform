"use client";

import { useState } from "react";
import { PrimaryButton } from "../../ui";

export function DepositButton({ token, amount }: { token: string; amount: number }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/appointments/${encodeURIComponent(token)}/deposit`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) throw new Error(body.error ?? "Card payment isn't working right now.");
      window.location.href = body.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setLoading(false);
    }
  }

  return (
    <div>
      <PrimaryButton onClick={pay} disabled={loading} full>
        {loading ? "Opening secure payment…" : `Pay $${amount.toFixed(0)} deposit by card`}
      </PrimaryButton>
      {error && <p role="alert" className="mt-2 text-sm text-ink-red">{error}</p>}
    </div>
  );
}
