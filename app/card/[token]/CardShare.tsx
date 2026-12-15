"use client";

import { useState } from "react";

export function CardShare({ inviteUrl, artistName }: { inviteUrl: string; artistName: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const data = { title: `Book with ${artistName}`, text: `I get tattooed by ${artistName}. Book through my link:`, url: inviteUrl };
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(data);
        return;
      } catch {
        // Closed the share sheet, or sharing isn't allowed here: fall back to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy your invite link:", inviteUrl);
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex w-full items-center justify-center rounded-full border border-ink px-4 py-3 text-sm text-ink transition-colors hover:bg-ink/5"
    >
      {copied ? "Link copied" : "Share my invite link"}
    </button>
  );
}
