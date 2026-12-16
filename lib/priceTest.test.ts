import { impliedMultiplier, runPriceTest, tuneStyles, type PriceTestSample } from "./priceTest";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const pricing = { hourlyRate: 150, minimumPrice: 100, rangeSpreadPct: 0.15 };

assert(impliedMultiplier({ style: "Color", rawHours: 2, price: 300 }, 150) === 1, "price equal to hours x rate implies 1.0");
assert(impliedMultiplier({ style: "Color", rawHours: 2, price: 450 }, 150) === 1.5, "charging 50% more implies 1.5");
assert(impliedMultiplier({ style: "Color", rawHours: 0, price: 450 }, 150) === null, "no hours, no multiplier");

// An artist who charges about 30% more than the analyzer's hours x rate on
// black & grey work, and right at it on traditional.
const samples: PriceTestSample[] = [
  { style: "Black & Grey", rawHours: 2, price: 390 },
  { style: "Black & Grey", rawHours: 4, price: 780 },
  { style: "Black & Grey", rawHours: 3, price: 600 },
  { style: "Traditional", rawHours: 2, price: 300 },
  { style: "Traditional", rawHours: 3, price: 450 },
  { style: "Traditional", rawHours: 1.5, price: 220 },
];

{
  const tuned = tuneStyles(samples, 150);
  assert(tuned.get("black & grey")!.multiplier === 1.3, `black & grey tunes to 1.3 (got ${tuned.get("black & grey")!.multiplier})`);
  assert(tuned.get("traditional")!.multiplier === 1, "traditional tunes to 1.0");
  assert(tuned.get("blackwork")!.followed === "Black & Grey", "blackwork follows black & grey");
  assert(tuned.get("japanese")!.multiplier === 1, "japanese follows traditional");
  assert(!tuned.has("realism"), "styles with no tattoos and no related ones are left alone");
}

{
  const report = runPriceTest(samples, pricing, [{ name: "Black & Grey", multiplier: 1 }, { name: "Traditional", multiplier: 1 }], "PRICE");
  assert(report.results.length === 6, "every tattoo gets a result");
  assert(report.avgOffAfter < report.avgOffBefore, `tuning brings estimates closer (${(report.avgOffBefore * 100).toFixed(0)}% -> ${(report.avgOffAfter * 100).toFixed(0)}%)`);
  assert(report.inRangeAfter >= report.inRangeBefore, "at least as many prices land in the range after");
  const bg = report.changes.find((c) => c.style === "Black & Grey");
  assert(bg?.before === 1 && bg.after === 1.3 && bg.basedOn === 3, "the change list shows black & grey moving 1.0 -> 1.3");
  assert(!report.changes.some((c) => c.style === "Traditional"), "unchanged styles aren't listed");
  assert(report.changes.some((c) => c.style === "Blackwork" && c.before === null), "a related style with no setting yet is listed as new");
}

// Leave one out: a style with a single tattoo can't learn from itself, so
// its "after" stays at the current setting.
{
  const report = runPriceTest([{ style: "Realism", rawHours: 4, price: 1200 }, ...samples], pricing, [], "TIME");
  const realism = report.results[0];
  assert(realism.after.mid === realism.before.mid, "a lone style's after-price doesn't cheat by using its own price");
}

// Time mode lands on the same prices as Price mode.
{
  const a = runPriceTest(samples, pricing, [], "TIME");
  const b = runPriceTest(samples, pricing, [], "PRICE");
  assert(Math.abs(a.avgOffAfter - b.avgOffAfter) < 0.02, "Time and Price mode agree on how close it gets");
}

console.log("All price test checks passed.");
