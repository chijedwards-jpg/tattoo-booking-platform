"use client";

import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { fileToUploadDataUrl, MAX_UPLOAD_DATA_URL_LENGTH } from "@/lib/files";
import { PLACEMENTS } from "@/lib/placements";
import { Badge, Card, PrimaryButton, inputClass } from "../../ui";

const MAX_PHOTOS = 5;

const SIZES = [
  { value: "coin", label: "Coin-sized (1–2 in)" },
  { value: "palm", label: "Palm-sized (3–4 in)" },
  { value: "phone", label: "Phone-sized (5–6 in)" },
  { value: "hand", label: "Hand-sized (7–9 in)" },
  { value: "larger", label: "Larger than a hand" },
];

interface Result {
  routing: "GREEN_AUTO_BOOKABLE" | "YELLOW_ARTIST_REVIEW" | "RED_CONSULTATION_REQUIRED";
  showClientPrice: boolean;
  priceLow: number;
  priceHigh: number;
  hours: number;
  depositAmount: number;
  appliedMinimum: boolean;
  style: string;
  styleMultiplier: number;
  styleHasSetting: boolean;
  multiplierMode: "TIME" | "PRICE";
  complexity: number;
  confidence: number;
  reasons: string[];
}

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

const OUTCOME: Record<Result["routing"], { tone: "green" | "yellow" | "red"; badge: string; text: string }> = {
  GREEN_AUTO_BOOKABLE: {
    tone: "green",
    badge: "Books on its own",
    text: "Your client would see this price and pick a time right away.",
  },
  YELLOW_ARTIST_REVIEW: {
    tone: "yellow",
    badge: "Waits for your review",
    text: "Your client would be told you're taking a quick look, and you'd get the request to review.",
  },
  RED_CONSULTATION_REQUIRED: {
    tone: "red",
    badge: "Needs a consultation",
    text: "Your client would be asked to book a consultation with you first.",
  },
};

export function TryEstimateFlow() {
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([]);
  const [placement, setPlacement] = useState("forearm");
  const [size, setSize] = useState("palm");
  const [inches, setInches] = useState("");
  const [freedom, setFreedom] = useState(20);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  function addPhotos(files: FileList | null) {
    if (!files) return;
    const added = Array.from(files).map((file) => ({ file, preview: URL.createObjectURL(file) }));
    setPhotos((cur) => [...cur, ...added].slice(0, MAX_PHOTOS));
    setResult(null);
  }

  async function run() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      // All the photos travel in one request, so they share its size limit.
      const imageDataUrls = await Promise.all(
        photos.map((p) => fileToUploadDataUrl(p.file, MAX_UPLOAD_DATA_URL_LENGTH / photos.length))
      );
      const custom = Number(inches);
      const res = await fetch("/api/settings/try-estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrls,
          placement,
          sizePreset: size,
          sizeInches: size === "larger" && custom > 0 ? Math.min(120, custom) : undefined,
          referenceFreedom: freedom,
          description: notes.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Something went wrong. Please try again.");
      setResult(body as Result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const outcome = result ? OUTCOME[result.routing] : null;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <div>
          <p className="text-xs text-grey">Photos (up to {MAX_PHOTOS}, like a client can send)</p>
          <div className="mt-2 flex flex-wrap gap-3">
            {photos.map((p, i) => (
              <div key={p.preview} className="relative h-24 w-24 overflow-hidden rounded-xl border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.preview} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setPhotos((cur) => cur.filter((_, j) => j !== i));
                    setResult(null);
                  }}
                  className="absolute right-1 top-1 rounded-full bg-paper/90 p-1 text-ink"
                  aria-label="Remove this photo"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <label className="focus-within:ring-2 focus-within:ring-ink-red flex h-24 w-24 cursor-pointer items-center justify-center rounded-xl border border-dashed border-line bg-paper text-center text-xs text-grey">
                Add photo
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    addPhotos(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs text-grey">
            Placement
            <select value={placement} onChange={(e) => { setPlacement(e.target.value); setResult(null); }} className={inputClass("mt-1")}>
              {PLACEMENTS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-grey">
            Size
            <select value={size} onChange={(e) => { setSize(e.target.value); setResult(null); }} className={inputClass("mt-1")}>
              {SIZES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {size === "larger" && (
            <label className="text-xs text-grey">
              Longest side (inches, optional)
              <input
                inputMode="decimal"
                value={inches}
                onChange={(e) => { setInches(e.target.value.replace(/[^0-9.]/g, "")); setResult(null); }}
                placeholder="12"
                className={inputClass("mt-1")}
              />
            </label>
          )}
        </div>

        <label className="text-xs text-grey">
          How closely to follow the photo: {freedom}% toward your own take
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={freedom}
            onChange={(e) => { setFreedom(Number(e.target.value)); setResult(null); }}
            className="mt-2 w-full"
          />
        </label>

        <label className="text-xs text-grey">
          Client notes (optional)
          <textarea
            value={notes}
            onChange={(e) => { setNotes(e.target.value); setResult(null); }}
            rows={2}
            maxLength={2000}
            placeholder="Anything a client might write, like adding a name or changing the colors"
            className={inputClass("mt-1")}
          />
        </label>

        <div>
          <PrimaryButton onClick={run} disabled={photos.length === 0 || busy}>
            {busy ? "Reading the photo…" : "See the estimate"}
          </PrimaryButton>
        </div>
        {error && <p role="alert" className="text-sm text-ink-red">{error}</p>}
      </Card>

      {result && outcome && (
        <Card>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl text-ink">What your client would see</h2>
            <Badge tone={outcome.tone}>{outcome.badge}</Badge>
          </div>
          <p className="mt-2 text-sm text-ink">{outcome.text}</p>

          {result.showClientPrice ? (
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-paper p-3">
                <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Price</p>
                <p className="mt-1 font-display text-2xl text-ink">
                  {money(result.priceLow)}–{money(result.priceHigh)}
                </p>
              </div>
              <div className="rounded-xl bg-paper p-3">
                <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Time</p>
                <p className="mt-1 font-display text-2xl text-ink">{result.hours.toFixed(1)} hrs</p>
              </div>
              <div className="rounded-xl bg-paper p-3">
                <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Deposit</p>
                <p className="mt-1 font-display text-2xl text-ink">{money(result.depositAmount)}</p>
              </div>
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-paper p-3 text-sm text-ink">
              Your client wouldn&apos;t see a price yet. Once you approve it, they&apos;d get{" "}
              <strong>
                {money(result.priceLow)}–{money(result.priceHigh)}
              </strong>{" "}
              for about {result.hours.toFixed(1)} hours, unless you change it.
            </p>
          )}

          {result.reasons.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-medium text-ink">Why it didn&apos;t book on its own</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
                {result.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <Link href="/dashboard/settings/rules" className="mt-1 inline-block text-sm underline">
                Change your booking rules
              </Link>
            </div>
          )}

          <div className="mt-4 border-t border-line pt-3 text-sm text-grey">
            <p className="font-medium text-ink">How it got there</p>
            <ul className="mt-1 space-y-1">
              <li>
                Style read: {result.style}.{" "}
                {result.styleHasSetting
                  ? `Your setting for it is ×${result.styleMultiplier.toFixed(2)} on ${result.multiplierMode === "TIME" ? "time" : "price"}.`
                  : "You don't have a setting for it, so it's priced at your plain hourly rate."}
              </li>
              <li>
                Detail level {result.complexity} of 10, and the read was {Math.round(result.confidence * 100)}% sure.
              </li>
              {result.appliedMinimum && <li>Your minimum price kicked in.</li>}
            </ul>
            <p className="mt-2">
              Not what you&apos;d charge?{" "}
              <Link href="/dashboard/settings/styles" className="underline">
                Adjust your style settings
              </Link>{" "}
              or{" "}
              <Link href="/dashboard/settings/styles/price-test" className="underline">
                run the price test on your past tattoos
              </Link>
              .
            </p>
          </div>
        </Card>
      )}
    </div>
  );
}
