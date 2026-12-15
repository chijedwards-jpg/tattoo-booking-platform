/** A row of punch-card circles: filled ones are earned, the last is the reward. */
export function Stamps({ filled, total, size = "md" }: { filled: number; total: number; size?: "sm" | "md" | "lg" }) {
  const box = size === "sm" ? "h-2.5 w-2.5" : size === "lg" ? "h-10 w-10" : "h-6 w-6";
  return (
    <div className={`flex flex-wrap items-center ${size === "sm" ? "gap-1" : "gap-2"}`} aria-label={`${filled} of ${total} stamps`}>
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={`${box} shrink-0 rounded-full border-2 ${
            i < filled ? "border-ink-red bg-ink-red" : i === total - 1 ? "border-dashed border-ochre" : "border-line"
          }`}
        />
      ))}
    </div>
  );
}
