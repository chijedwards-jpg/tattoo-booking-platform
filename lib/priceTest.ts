/**
 * Price test: the artist runs 5 to 10 of their own past tattoos through the
 * estimator, with what they actually charged, and sees how close it gets.
 * Their style settings are then adjusted to match how they really price.
 *
 * Pure logic, no DB imports, same as pricingEngine.ts and calibration.ts.
 *
 * "After" figures are honest: each tattoo is re-priced with settings built
 * from the *other* tattoos only (leave one out), so the artist sees how the
 * site does on a tattoo it hasn't been tuned on, which is what a new
 * client's request is.
 */

import { calculateEstimate, type PricingConfigInput, type StyleConfig, type StyleMultiplierMode } from "./pricingEngine";
import { CALIBRATION_EXAMPLES, MAX_MULTIPLIER, MIN_MULTIPLIER, STYLE_FOLLOWS } from "./calibration";

export const MIN_SAMPLES = 5;
export const MAX_SAMPLES = 10;

export interface PriceTestSample {
  style: string; // what the analyzer read
  rawHours: number; // the analyzer's hours, before any multiplier
  price: number; // what the artist charged
}

export interface SampleResult {
  index: number;
  style: string;
  price: number;
  before: { low: number; high: number; mid: number; off: number; inRange: boolean };
  after: { low: number; high: number; mid: number; off: number; inRange: boolean };
}

export interface StyleChange {
  style: string;
  before: number | null; // null = the artist had no setting for it (priced at 1.0)
  after: number;
  basedOn: number; // how many of the artist's tattoos it came from
  followed: string | null; // set when the style copies a related style's result
}

export interface PriceTestReport {
  results: SampleResult[];
  changes: StyleChange[];
  avgOffBefore: number; // average distance from the real price, as a fraction
  avgOffAfter: number;
  inRangeBefore: number;
  inRangeAfter: number;
}

// Session floor used by the pricing engine; mirrored so a tiny hours read
// doesn't turn into a huge multiplier.
const MIN_SESSION_HOURS = 0.5;

function tidy(raw: number): number {
  const clamped = Math.min(MAX_MULTIPLIER, Math.max(MIN_MULTIPLIER, raw));
  return Math.round(clamped * 20) / 20;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * The multiplier that would have priced this tattoo at exactly what the
 * artist charged. Price over (hours x rate) works for both modes: in Time
 * mode it scales the hours, in Price mode the price, and the estimate's
 * middle comes out the same.
 */
export function impliedMultiplier(sample: PriceTestSample, hourlyRate: number): number | null {
  if (!(sample.price > 0) || !(hourlyRate > 0) || !(sample.rawHours > 0)) return null;
  return sample.price / (Math.max(MIN_SESSION_HOURS, sample.rawHours) * hourlyRate);
}

// Style name -> the core style it follows ("Fine Line" -> "Minimalist").
const LEADER_STYLE: Record<string, string> = Object.fromEntries(
  Object.entries(STYLE_FOLLOWS).map(([style, exampleId]) => [
    style.toLowerCase(),
    CALIBRATION_EXAMPLES.find((e) => e.id === exampleId)!.style,
  ])
);

/**
 * New multipliers from a set of tattoos: each style that has tattoos gets
 * the middle of their implied multipliers (the median, so one odd price
 * doesn't swing it), and related styles with no tattoos of their own
 * follow the core style they're grouped with. Other styles are left alone.
 */
export function tuneStyles(samples: PriceTestSample[], hourlyRate: number): Map<string, { multiplier: number; basedOn: number; followed: string | null }> {
  const byStyle = new Map<string, { name: string; values: number[] }>();
  for (const s of samples) {
    const m = impliedMultiplier(s, hourlyRate);
    if (m == null) continue;
    const key = s.style.toLowerCase();
    const entry = byStyle.get(key) ?? { name: s.style, values: [] };
    entry.values.push(m);
    byStyle.set(key, entry);
  }

  const out = new Map<string, { multiplier: number; basedOn: number; followed: string | null }>();
  for (const [key, { values }] of byStyle) {
    out.set(key, { multiplier: tidy(median(values)), basedOn: values.length, followed: null });
  }
  for (const [follower, leader] of Object.entries(LEADER_STYLE)) {
    if (out.has(follower)) continue;
    const lead = out.get(leader.toLowerCase());
    if (lead && lead.followed === null) out.set(follower, { multiplier: lead.multiplier, basedOn: lead.basedOn, followed: leader });
  }
  return out;
}

function estimateFor(
  sample: PriceTestSample,
  pricing: PricingConfigInput,
  styles: StyleConfig[],
  mode: StyleMultiplierMode
) {
  const e = calculateEstimate(
    { detectedStyle: sample.style, estimatedHours: sample.rawHours, complexity: 5, confidence: 1, colorVsBW: "black_grey" },
    pricing,
    styles,
    mode
  );
  const mid = (e.priceLow + e.priceHigh) / 2;
  return {
    low: e.priceLow,
    high: e.priceHigh,
    mid: Math.round(mid * 100) / 100,
    off: Math.abs(mid - sample.price) / sample.price,
    inRange: sample.price >= e.priceLow && sample.price <= e.priceHigh,
  };
}

function withTuned(current: StyleConfig[], tuned: Map<string, { multiplier: number }>): StyleConfig[] {
  const merged = new Map(current.map((s) => [s.name.toLowerCase(), { ...s }]));
  for (const [key, t] of tuned) {
    const existing = merged.get(key);
    if (existing) existing.multiplier = t.multiplier;
    else merged.set(key, { name: key, multiplier: t.multiplier });
  }
  return [...merged.values()];
}

/**
 * The whole test: how each tattoo prices today, how it prices once the
 * settings are tuned on the other tattoos, and the style changes the full
 * set of tattoos asks for.
 */
export function runPriceTest(
  samples: PriceTestSample[],
  pricing: PricingConfigInput,
  currentStyles: StyleConfig[],
  mode: StyleMultiplierMode
): PriceTestReport {
  const results: SampleResult[] = samples.map((sample, index) => {
    const before = estimateFor(sample, pricing, currentStyles, mode);
    const others = samples.filter((_, i) => i !== index);
    const after = estimateFor(sample, pricing, withTuned(currentStyles, tuneStyles(others, pricing.hourlyRate)), mode);
    return { index, style: sample.style, price: sample.price, before, after };
  });

  const currentByName = new Map(currentStyles.map((s) => [s.name.toLowerCase(), s]));
  const changes: StyleChange[] = [];
  for (const [key, t] of tuneStyles(samples, pricing.hourlyRate)) {
    const existing = currentByName.get(key);
    const name = existing?.name ?? samples.find((s) => s.style.toLowerCase() === key)?.style ?? displayName(key);
    const before = existing?.multiplier ?? null;
    if (before !== null && Math.abs(before - t.multiplier) < 0.001) continue;
    changes.push({ style: name, before, after: t.multiplier, basedOn: t.basedOn, followed: t.followed });
  }

  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  return {
    results,
    changes,
    avgOffBefore: avg(results.map((r) => r.before.off)),
    avgOffAfter: avg(results.map((r) => r.after.off)),
    inRangeBefore: results.filter((r) => r.before.inRange).length,
    inRangeAfter: results.filter((r) => r.after.inRange).length,
  };
}

// Style keys are lowercased for matching; show them the way the analyzer
// names them.
function displayName(key: string): string {
  const known = [...Object.keys(STYLE_FOLLOWS), ...CALIBRATION_EXAMPLES.map((e) => e.style), "Other"];
  return known.find((n) => n.toLowerCase() === key) ?? key;
}
