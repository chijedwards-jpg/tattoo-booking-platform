"use client";

import { useState } from "react";
import { Field, PrimaryButton, inputClass } from "../ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Something went wrong.");
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper text-ink">
      <div className="w-full max-w-sm px-6">
        <h1 className="font-display text-3xl text-ink">Reset your password</h1>

        {sent ? (
          <p className="mt-6 rounded-xl border border-line bg-card px-4 py-3 text-sm text-ink">
            If an account uses that email, a reset link is on its way. It expires in an hour.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <p className="text-sm text-grey">
              Enter the email you signed up with and we'll send you a link to choose a new password.
            </p>
            <Field label="Email">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className={inputClass()}
              />
            </Field>

            {error && (
              <p role="alert" className="rounded-xl border border-ink-red/40 bg-ink-red/10 px-4 py-3 text-sm text-ink">
                {error}
              </p>
            )}

            <PrimaryButton type="submit" full disabled={submitting}>
              {submitting ? "Sending…" : "Send reset link"}
            </PrimaryButton>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-grey">
          <a href="/login" className="text-ink underline">
            Back to log in
          </a>
        </p>
      </div>
    </main>
  );
}
