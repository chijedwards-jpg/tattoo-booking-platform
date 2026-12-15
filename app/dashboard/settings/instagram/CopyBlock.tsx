"use client";

import { useState } from "react";
import { GhostButton, inputClass } from "../../../ui";

export function CopyBlock({ title, hint, initial }: { title: string; hint: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [copied, setCopied] = useState(false);

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="mt-0.5 text-sm text-grey">{hint}</p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setCopied(false);
        }}
        rows={Math.min(6, Math.max(3, Math.ceil(text.length / 70)))}
        className={inputClass("mt-3 resize-y")}
      />
      <div className="mt-3">
        <GhostButton onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}>
          {copied ? "Copied" : "Copy"}
        </GhostButton>
      </div>
    </div>
  );
}
