"use client";

/**
 * The "text me" box under a phone field. Unticked by default: clients only
 * get texts after agreeing here, which US carriers require.
 */
export function TextOptIn({
  artistName,
  checked,
  onChange,
  disabled,
}: {
  artistName: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`mt-2 flex items-start gap-2 text-xs text-grey ${disabled ? "opacity-50" : ""}`}>
      <input
        type="checkbox"
        checked={checked && !disabled}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-ink-red"
      />
      <span>
        Text me about my appointment with {artistName} (booking confirmation and reminders). A few texts per
        booking. Message and data rates may apply. Reply STOP to stop.
      </span>
    </label>
  );
}
