"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, GhostButton, PrimaryButton, inputClass } from "../../ui";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

export function StartStudioForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await call("/api/studio", "POST", { name });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <label className="text-xs text-grey">
        Studio name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Black Lotus Tattoo" className={inputClass("mt-1")} />
      </label>
      <div className="mt-4">
        <PrimaryButton onClick={start} disabled={busy || name.trim().length < 2}>
          {busy ? "Starting…" : "Start a studio"}
        </PrimaryButton>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-ink-red">{error}</p>}
    </Card>
  );
}

export function InvitePanel({ invites }: { invites: { id: string; email: string | null; expiresAt: string }[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function invite() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const data = await call("/api/studio/invites", "POST", { email });
      setLink(data.url);
      setEmail("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    try {
      await call(`/api/studio/invites/${id}`, "DELETE");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  return (
    <Card>
      <p className="text-sm font-medium text-ink">Invite an artist</p>
      <p className="mt-0.5 text-sm text-grey">
        Makes a join link that works once and lasts 7 days. Send it to the artist yourself, by text or email. Each artist
        who joins adds one artist to your plan.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-[14rem] flex-1 text-xs text-grey">
          Their email, to remember who it's for (optional)
          <input value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass("mt-1")} />
        </label>
        <PrimaryButton onClick={invite} disabled={busy}>
          {busy ? "Making link…" : "Make a join link"}
        </PrimaryButton>
      </div>
      {link && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-paper p-3">
          <code className="min-w-0 flex-1 break-all text-xs text-ink">{link}</code>
          <GhostButton
            onClick={() => {
              navigator.clipboard.writeText(link).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy"}
          </GhostButton>
        </div>
      )}
      {invites.length > 0 && (
        <div className="mt-4">
          <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Open invites</p>
          <ul className="mt-1 space-y-1 text-sm">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2">
                <span className="text-ink">
                  {i.email ?? "Invite link"}{" "}
                  <span className="text-xs text-grey">
                    · works until {new Date(i.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </span>
                </span>
                <button type="button" onClick={() => cancel(i.id)} className="text-xs text-grey underline hover:text-ink-red">
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-ink-red">{error}</p>}
    </Card>
  );
}

function ConfirmButton({ label, confirmText, url, method, after }: { label: string; confirmText: string; url: string; method: string; after?: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      await call(url, method);
      after?.();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button type="button" onClick={run} disabled={busy} className="text-sm text-grey underline hover:text-ink-red">
        {busy ? "Working…" : label}
      </button>
      {error && <span className="ml-2 text-xs text-ink-red">{error}</span>}
    </span>
  );
}

export function RemoveMemberButton({ memberId, name }: { memberId: string; name: string }) {
  return (
    <ConfirmButton
      label="Remove"
      confirmText={`Remove ${name} from the studio? Your plan stops covering them, so they'll need their own plan to keep taking bookings.`}
      url={`/api/studio/members/${memberId}`}
      method="DELETE"
    />
  );
}

export function LeaveStudioButton({ name }: { name: string }) {
  return (
    <ConfirmButton
      label="Leave this studio"
      confirmText={`Leave ${name}? The studio's plan stops covering you, so you'll need your own plan to keep taking bookings.`}
      url="/api/studio/leave"
      method="POST"
    />
  );
}

export function CloseStudioButton() {
  return (
    <ConfirmButton
      label="Close this studio"
      confirmText="Close the studio? Every artist goes back to their own account, and anyone without their own plan stops taking bookings until they start one."
      url="/api/studio"
      method="DELETE"
    />
  );
}
