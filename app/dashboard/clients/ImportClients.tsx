"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";

type Result = {
  added: number;
  alreadyOnList: number;
  skippedNoEmail: number;
  skippedDuplicate: number;
  tooMany: boolean;
};

export function ImportClients() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setResult(null);
    if (file.size > 1_000_000) {
      setError("That file is too big. The limit is 1 MB.");
      return;
    }
    setBusy(true);
    try {
      const csv = await file.text();
      const res = await fetch("/api/clients/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? "The import didn't work. Try again.");
      else {
        setResult(data);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-4 py-2 text-sm text-ink hover:border-ink-red/40"
      >
        <Upload size={14} /> Import clients
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <p className="text-sm font-medium text-ink">Import clients from a file</p>
      <p className="mt-1 text-sm text-grey">
        Export your client list from your old booking app or spreadsheet as a CSV file. The first row should name the
        columns. We read Name (or First name and Last name), Email, Phone and Notes. Every client needs an email.
      </p>
      <p className="mt-1 text-sm text-grey">
        Nothing is sent to imported clients, and they aren&apos;t signed up for texts. Notes become your private notes.
      </p>
      <label className="focus-within:ring-2 focus-within:ring-ink-red mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm text-paper">
        <Upload size={14} /> {busy ? "Importing…" : "Choose CSV file"}
        <input
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {error && <p role="alert" className="mt-3 text-sm text-ink-red">{error}</p>}
      {result && (
        <p className="mt-3 text-sm text-ink">
          Added {result.added} {result.added === 1 ? "client" : "clients"}.
          {result.alreadyOnList > 0 && ` ${result.alreadyOnList} were already on your list.`}
          {result.skippedNoEmail > 0 && ` Skipped ${result.skippedNoEmail} without a valid email.`}
          {result.skippedDuplicate > 0 && ` Skipped ${result.skippedDuplicate} repeated in the file.`}
          {result.tooMany && " Only the first 2,000 were imported. Split the file to add the rest."}
        </p>
      )}
    </div>
  );
}
