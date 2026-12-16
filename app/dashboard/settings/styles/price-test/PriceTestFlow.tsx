"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { fileToUploadDataUrl } from "@/lib/files";
import { PLACEMENTS } from "@/lib/placements";
import { Card, GhostButton, PrimaryButton, inputClass } from "../../../../ui";

const MIN = 5;
const MAX = 10;

const SIZES = [
  { value: "coin", label: "Coin-sized (1–2 in)" },
  { value: "palm", label: "Palm-sized (3–4 in)" },
  { value: "phone", label: "Phone-sized (5–6 in)" },
  { value: "hand", label: "Hand-sized (7–9 in)" },
  { value: "larger", label: "Larger than a hand" },
];

interface Row {
  id: number;
  image: string | null;
  placement: string;
  size: string;
  price: string;
}

interface Analysis {
  style: string;
  rawHours: number;
}

interface Estimate {
  low: number;
  high: number;
  mid: number;
  off: number;
  inRange: boolean;
}

interface Report {
  results: { index: number; style: string; price: number; before: Estimate; after: Estimate }[];
  changes: { style: string; before: number | null; after: number; basedOn: number; followed: string | null }[];
  avgOffBefore: number;
  avgOffAfter: number;
  inRangeBefore: number;
  inRangeAfter: number;
}

let nextId = 1;
const emptyRow = (): Row => ({ id: nextId++, image: null, placement: "forearm", size: "palm", price: "" });

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function PriceTestFlow({ hourlyRate, approvalOn }: { hourlyRate: number; approvalOn: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: MIN }, emptyRow));
  const [analyses, setAnalyses] = useState<(Analysis | null)[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = rows.filter((r) => r.image && Number(r.price) > 0);

  function update(id: number, patch: Partial<Row>) {
    setRows((cur) => cur.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setReport(null);
    setSaved(false);
  }

  async function pickPhoto(id: number, file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      // Ten photos go up one at a time, so each can use the full limit.
      update(id, { image: await fileToUploadDataUrl(file) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't use that photo.");
    }
  }

  async function runTest() {
    setError(null);
    setReport(null);
    setSaved(false);
    const used = ready;
    const results: (Analysis | null)[] = [];
    try {
      for (let i = 0; i < used.length; i++) {
        setProgress(`Reading tattoo ${i + 1} of ${used.length}…`);
        const row = used[i];
        const res = await fetch("/api/settings/price-test/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageDataUrl: row.image, placement: row.placement, sizePreset: row.size }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(`Tattoo ${i + 1}: ${body.error ?? "couldn't be read."}`);
        results.push(body as Analysis);
      }
      setAnalyses(results);
      setProgress("Comparing with your prices…");
      setReport(await priceTest(used, results, false));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setProgress(null);
    }
  }

  async function priceTest(used: Row[], results: (Analysis | null)[], save: boolean): Promise<Report> {
    const res = await fetch("/api/settings/price-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        save,
        samples: used.map((r, i) => ({ style: results[i]!.style, rawHours: results[i]!.rawHours, price: Number(r.price) })),
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? "Couldn't run the test.");
    return body.report as Report;
  }

  async function saveSettings() {
    setSaving(true);
    setError(null);
    try {
      setReport(await priceTest(ready, analyses, true));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-grey">
        Your hourly rate is {money(hourlyRate)}.{" "}
        <Link href="/dashboard/settings/pricing" className="underline">
          Change it first
        </Link>{" "}
        if it's out of date, since every estimate starts from it.
      </p>

      {rows.map((row, i) => (
        <Card key={row.id} className="flex flex-wrap items-end gap-4">
          <label className="focus-within:ring-2 focus-within:ring-ink-red flex h-24 w-24 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-paper text-center text-xs text-grey">
            {row.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={row.image} alt={`Tattoo ${i + 1}`} className="h-full w-full object-cover" />
            ) : (
              <span>Add photo</span>
            )}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => pickPhoto(row.id, e.target.files?.[0])} />
          </label>
          <div className="grid min-w-[14rem] flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs text-grey">
              Placement
              <select value={row.placement} onChange={(e) => update(row.id, { placement: e.target.value })} className={inputClass("mt-1")}>
                {PLACEMENTS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-grey">
              Size
              <select value={row.size} onChange={(e) => update(row.id, { size: e.target.value })} className={inputClass("mt-1")}>
                {SIZES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-grey">
              What you charged ($)
              <input
                inputMode="decimal"
                value={row.price}
                onChange={(e) => update(row.id, { price: e.target.value.replace(/[^0-9.]/g, "") })}
                placeholder="350"
                className={inputClass("mt-1")}
              />
            </label>
          </div>
          {rows.length > MIN && (
            <button
              type="button"
              onClick={() => setRows((cur) => cur.filter((r) => r.id !== row.id))}
              className="text-grey hover:text-ink-red"
              aria-label="Remove this tattoo"
            >
              <Trash2 size={16} />
            </button>
          )}
        </Card>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        {rows.length < MAX && (
          <GhostButton onClick={() => setRows((cur) => [...cur, emptyRow()])}>
            <Plus size={14} /> Add another tattoo
          </GhostButton>
        )}
        <PrimaryButton onClick={runTest} disabled={ready.length < MIN || progress !== null}>
          {progress ?? `Run the test on ${ready.length} tattoo${ready.length === 1 ? "" : "s"}`}
        </PrimaryButton>
      </div>
      {ready.length < MIN && (
        <p className="text-xs text-grey">Add a photo and a price for at least {MIN} tattoos to run the test.</p>
      )}
      {error && <p role="alert" className="text-sm text-ink-red">{error}</p>}

      {report && (
        <Card>
          <h2 className="font-display text-xl text-ink">How close the site got</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-paper p-3">
              <p className="font-mono text-[11px] uppercase tracking-wide text-grey">With your settings now</p>
              <p className="mt-1 font-display text-2xl text-ink">{pct(report.avgOffBefore)} off</p>
              <p className="text-xs text-grey">
                {report.inRangeBefore} of {report.results.length} of your prices fell inside the range a client would see
              </p>
            </div>
            <div className="rounded-xl bg-paper p-3">
              <p className="font-mono text-[11px] uppercase tracking-wide text-grey">After adjusting</p>
              <p className="mt-1 font-display text-2xl text-ink">{pct(report.avgOffAfter)} off</p>
              <p className="text-xs text-grey">
                {report.inRangeAfter} of {report.results.length} inside the range
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-grey">
            To keep this honest, each tattoo's "after" price is worked out from your other tattoos only, the same way a
            new client's request would be priced.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-grey">
                <tr>
                  <th className="py-1 pr-3">Tattoo</th>
                  <th className="py-1 pr-3">Style read</th>
                  <th className="py-1 pr-3">You charged</th>
                  <th className="py-1 pr-3">Estimate now</th>
                  <th className="py-1">After adjusting</th>
                </tr>
              </thead>
              <tbody>
                {report.results.map((r) => (
                  <tr key={r.index} className="border-t border-line">
                    <td className="py-2 pr-3">
                      {ready[r.index]?.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={ready[r.index].image!} alt="" className="h-10 w-10 rounded-md object-cover" />
                      ) : (
                        r.index + 1
                      )}
                    </td>
                    <td className="py-2 pr-3">{r.style}</td>
                    <td className="py-2 pr-3">{money(r.price)}</td>
                    <td className="py-2 pr-3">
                      {money(r.before.low)}–{money(r.before.high)}
                    </td>
                    <td className="py-2">
                      {money(r.after.low)}–{money(r.after.high)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {report.changes.length > 0 ? (
            <div className="mt-4">
              <p className="text-sm font-medium text-ink">Settings this would change</p>
              <ul className="mt-1 space-y-1 text-sm text-ink">
                {report.changes.map((c) => (
                  <li key={c.style}>
                    {c.style}: {c.before == null ? "new" : `×${c.before.toFixed(2)}`} → ×{c.after.toFixed(2)}
                    <span className="text-grey">
                      {c.followed ? ` (follows ${c.followed})` : ` (from ${c.basedOn} tattoo${c.basedOn === 1 ? "" : "s"})`}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center gap-3">
                <PrimaryButton onClick={saveSettings} disabled={saving || saved}>
                  {saving ? "Saving…" : saved ? "Saved" : "Use these settings"}
                </PrimaryButton>
                {saved && <span className="text-sm text-pine">Your style settings are updated.</span>}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink">Your settings already match how you price these tattoos. Nothing to change.</p>
          )}

          <p className="mt-5 text-sm text-grey">
            {approvalOn
              ? "Every estimate waits for your OK before a client sees it."
              : "Want to see every estimate before your clients do?"}{" "}
            <Link href="/dashboard/settings/rules#approval" className="underline">
              {approvalOn ? "Change that in Booking rules" : "Turn on approval in Booking rules"}
            </Link>
            .
          </p>
        </Card>
      )}
    </div>
  );
}
