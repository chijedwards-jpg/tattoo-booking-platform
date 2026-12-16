"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PrimaryButton } from "../../../ui";

export function ConnectStripeButton({ label }: { label: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/connect/onboard", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.url) throw new Error(body.error ?? "Couldn't open Stripe.");
      window.location.href = body.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open Stripe.");
      setLoading(false);
    }
  }

  return (
    <div>
      <PrimaryButton onClick={go} disabled={loading}>
        {loading ? "Opening Stripe…" : label}
      </PrimaryButton>
      {error && <p role="alert" className="mt-2 text-sm text-ink-red">{error}</p>}
    </div>
  );
}

export function CardDepositsToggle({ initial, canTurnOn }: { initial: boolean; canTurnOn: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setOn(next);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/card-deposits", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't save.");
      router.refresh();
    } catch (err) {
      setOn(!next);
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          disabled={saving || (!canTurnOn && !on)}
          onChange={(e) => toggle(e.target.checked)}
          className="mt-1"
        />
        <span>
          <span className="block text-sm font-medium text-ink">Let clients pay the deposit by card</span>
          <span className="block text-sm text-grey">
            Clients see a &quot;Pay deposit by card&quot; button on their appointment page and in their emails. Once they
            pay, the deposit shows as received here automatically. Your other payment instructions (cash, Venmo) still
            show too.
          </span>
        </span>
      </label>
      {error && <p role="alert" className="mt-2 text-xs text-ink-red">{error}</p>}
    </div>
  );
}
