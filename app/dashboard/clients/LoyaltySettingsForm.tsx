"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Chip, PrimaryButton, inputClass } from "../../ui";
import { HEALED_WEEK_OPTIONS, STAMP_OPTIONS } from "@/lib/loyaltyOptions";

export type LoyaltySettings = {
  enabled: boolean;
  stampsForReward: number;
  reward: string;
  friendStamps: boolean;
  healedCheckInWeeks: number | null;
};

export function LoyaltySettingsForm({ initial }: { initial: LoyaltySettings }) {
  const router = useRouter();
  const [s, setS] = useState<LoyaltySettings>(initial);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof LoyaltySettings>(key: K, value: LoyaltySettings[K]) {
    setSaved(false);
    setS((cur) => ({ ...cur, [key]: value }));
  }

  async function save() {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch("/api/settings/loyalty", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(s),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Couldn't save.");
      }
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  const summary = [
    initial.enabled ? `Loyalty card on: ${initial.stampsForReward} stamps for ${initial.reward.toLowerCase()}` : "Loyalty card off",
    initial.healedCheckInWeeks ? `healed-up check-in after ${initial.healedCheckInWeeks} weeks` : "healed-up check-in off",
  ].join(" · ");

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between text-left">
        <span>
          <span className="block text-sm font-medium text-ink">Loyalty card and check-ins</span>
          <span className="block text-xs text-grey">{summary}</span>
        </span>
        <span className="text-xs text-grey">{open ? "Hide" : "Edit"}</span>
      </button>

      {open && (
        <div className="mt-5 border-t border-line pt-5">
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={s.enabled} onChange={(e) => set("enabled", e.target.checked)} className="mt-1" />
            <span>
              <span className="block text-sm font-medium text-ink">Give clients a punch card</span>
              <span className="block text-sm text-grey">
                Each finished tattoo is a stamp. When the card is full, they get the reward. Clients see their card from
                the link in their appointment emails.
              </span>
            </span>
          </label>

          {s.enabled && (
            <div className="mt-4 space-y-4 pl-7">
              <div>
                <p className="text-xs text-grey">Stamps to fill the card</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {STAMP_OPTIONS.map((n) => (
                    <Chip key={n} active={s.stampsForReward === n} onClick={() => set("stampsForReward", n)}>
                      {n}
                    </Chip>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs text-grey">The reward</p>
                <input
                  value={s.reward}
                  onChange={(e) => set("reward", e.target.value)}
                  maxLength={80}
                  placeholder="A free flash piece"
                  className={inputClass("mt-2 max-w-sm")}
                />
              </div>
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" checked={s.friendStamps} onChange={(e) => set("friendStamps", e.target.checked)} className="mt-1" />
                <span>
                  <span className="block text-sm text-ink">A stamp for each friend they bring in</span>
                  <span className="block text-sm text-grey">
                    Clients get an invite link on their card. When a friend books through it and gets tattooed, the
                    client earns a stamp.
                  </span>
                </span>
              </label>
            </div>
          )}

          <div className="mt-6">
            <p className="text-sm font-medium text-ink">Healed-up check-in</p>
            <p className="mt-0.5 text-sm text-grey">
              A friendly email after a tattoo saying they should be all healed up, with a link to book their next piece.
              Skipped for anyone who already has another appointment with you.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Chip active={s.healedCheckInWeeks == null} onClick={() => set("healedCheckInWeeks", null)}>
                Off
              </Chip>
              {HEALED_WEEK_OPTIONS.map((w) => (
                <Chip key={w} active={s.healedCheckInWeeks === w} onClick={() => set("healedCheckInWeeks", w)}>
                  {w} weeks after
                </Chip>
              ))}
            </div>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <PrimaryButton onClick={save} disabled={saving || (s.enabled && !s.reward.trim())}>
              {saving ? "Saving…" : "Save"}
            </PrimaryButton>
            {saved && <span className="text-sm text-pine">Saved</span>}
          </div>
          {error && <p role="alert" className="mt-2 text-xs text-ink-red">{error}</p>}
        </div>
      )}
    </div>
  );
}
