"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field, PrimaryButton, inputClass } from "../ui";

export default function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Something went wrong.");
      }
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper text-ink">
      <div className="w-full max-w-sm px-6">
        <h1 className="font-display text-3xl text-ink">Choose a new password</h1>

        {!token ? (
          <p className="mt-6 text-sm text-grey">
            This link is missing its code.{" "}
            <a href="/forgot-password" className="text-ink underline">
              Ask for a new reset link
            </a>
            .
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <Field label="New password (min. 8 characters)">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                className={inputClass()}
              />
            </Field>
            <Field label="Type it again">
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                className={inputClass()}
              />
            </Field>

            {error && (
              <p role="alert" className="rounded-xl border border-ink-red/40 bg-ink-red/10 px-4 py-3 text-sm text-ink">
                {error}{" "}
                {error.includes("reset link") && (
                  <a href="/forgot-password" className="underline">
                    Get a new link
                  </a>
                )}
              </p>
            )}

            <PrimaryButton type="submit" full disabled={submitting}>
              {submitting ? "Saving…" : "Save new password"}
            </PrimaryButton>
          </form>
        )}
      </div>
    </main>
  );
}
