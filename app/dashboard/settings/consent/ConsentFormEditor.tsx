"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field, PrimaryButton, inputClass } from "../../../ui";

type Form = { enabled: boolean; title: string; body: string; askDateOfBirth: boolean };

export function ConsentFormEditor({ initial }: { initial: Form }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings/consent", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't save.");
      setMessage({ ok: true, text: "Saved." });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't save." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 rounded-2xl border border-line bg-card p-5">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={form.enabled}
          onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          className="mt-1"
        />
        <span>
          <span className="block text-sm font-medium text-ink">Ask clients to sign before their tattoo</span>
          <span className="block text-sm text-grey">
            Booked clients get a &quot;Sign your consent form&quot; link on their appointment page and in their booking email.
          </span>
        </span>
      </label>

      <Field label="Form title">
        <input
          value={form.title}
          maxLength={120}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          className={inputClass()}
        />
      </Field>

      <Field label="Form text (your own wording)">
        <textarea
          value={form.body}
          maxLength={20000}
          rows={14}
          onChange={(e) => setForm({ ...form, body: e.target.value })}
          placeholder="Paste or write the consent and release form you use in your shop."
          className={inputClass("resize-y")}
        />
      </Field>

      <label className="flex cursor-pointer items-center gap-3 text-sm text-ink">
        <input
          type="checkbox"
          checked={form.askDateOfBirth}
          onChange={(e) => setForm({ ...form, askDateOfBirth: e.target.checked })}
        />
        Ask for the client&apos;s date of birth
      </label>

      <div className="flex items-center gap-3">
        <PrimaryButton onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save form"}
        </PrimaryButton>
        {message && <span className={`text-sm ${message.ok ? "text-grey" : "text-ink-red"}`}>{message.text}</span>}
      </div>
    </div>
  );
}
