"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Field, PrimaryButton, inputClass } from "../../../ui";

export function SignForm({ token, askDateOfBirth }: { token: string; askDateOfBirth: boolean }) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  // Drawing needs a finger, pen or mouse. Typing the name works from a
  // keyboard or screen reader, and the typed name becomes the signature.
  const [mode, setMode] = useState<"draw" | "type">("draw");
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111";
  }, []);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext("2d")!;
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHasInk(true);
  }

  function clear() {
    const canvas = canvasRef.current!;
    canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  }

  /** Writes the typed name onto the signature box, which is what gets saved. */
  function inkTypedName(): void {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    // Sizes in the same units the drawing uses (the box may be hidden now).
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.width / ratio;
    const height = canvas.height / ratio;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#111";
    ctx.textBaseline = "middle";
    let size = 40;
    do {
      ctx.font = `italic ${size}px "Brush Script MT", "Segoe Script", cursive`;
      size -= 2;
    } while (ctx.measureText(name.trim()).width > width - 24 && size > 12);
    ctx.fillText(name.trim(), 12, height / 2);
  }

  function switchMode(next: "draw" | "type") {
    clear();
    setMode(next);
  }

  async function submit() {
    setError(null);
    if (name.trim().length < 2) return setError("Type your full name.");
    if (askDateOfBirth && !dob) return setError("Enter your date of birth.");
    if (!agree) return setError("Tick the box to agree to the form.");
    if (mode === "draw" && !hasInk) return setError("Sign in the box, or choose to type your signature instead.");
    if (mode === "type") inkTypedName();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/appointments/${encodeURIComponent(token)}/consent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signerName: name.trim(),
          dateOfBirth: askDateOfBirth ? dob : null,
          agree: true,
          signatureDataUrl: canvasRef.current!.toDataURL("image/png"),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't save your signature.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your signature.");
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-6 space-y-4">
      <Field label="Your full name">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={inputClass()} autoComplete="name" />
      </Field>
      {askDateOfBirth && (
        <Field label="Date of birth">
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={inputClass()} autoComplete="bday" />
        </Field>
      )}
      <label className="flex cursor-pointer items-start gap-3 text-sm text-ink">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" />
        I have read this form and agree to it.
      </label>
      <div>
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] uppercase tracking-wide text-grey">
            {mode === "draw" ? "Sign here" : "Your signature"}
          </span>
          <div className="flex gap-3">
            {mode === "draw" && (
              <button type="button" onClick={clear} className="text-xs text-grey underline">
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => switchMode(mode === "draw" ? "type" : "draw")}
              className="text-xs text-ink underline"
            >
              {mode === "draw" ? "Type my signature instead" : "Draw my signature instead"}
            </button>
          </div>
        </div>
        {mode === "type" && (
          <p className="mt-1 text-sm text-grey">
            Your full name above will be used as your signature. Signing this way counts the same as drawing it.
          </p>
        )}
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={mode === "draw" ? "Signature box: draw your signature with a finger, pen or mouse" : "Your typed signature"}
          onPointerDown={mode === "draw" ? start : undefined}
          onPointerMove={mode === "draw" ? move : undefined}
          onPointerUp={() => (drawing.current = false)}
          onPointerCancel={() => (drawing.current = false)}
          className={`mt-1 h-36 w-full touch-none rounded-lg border border-line bg-white ${mode === "type" ? "hidden" : ""}`}
        />
      </div>
      {error && <p role="alert" className="text-sm text-ink-red">{error}</p>}
      <PrimaryButton onClick={submit} disabled={submitting} full>
        {submitting ? "Saving…" : "Sign form"}
      </PrimaryButton>
    </div>
  );
}
