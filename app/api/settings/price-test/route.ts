import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { VALID_STYLES } from "@/lib/aiAnalysis";
import { MAX_SAMPLES, MIN_SAMPLES, runPriceTest } from "@/lib/priceTest";

const Schema = z.object({
  samples: z
    .array(
      z.object({
        style: z.string().refine((s) => VALID_STYLES.includes(s), "Unknown style"),
        rawHours: z.number().positive().max(100),
        price: z.number().positive().max(100000),
      })
    )
    .min(MIN_SAMPLES, `Add at least ${MIN_SAMPLES} tattoos`)
    .max(MAX_SAMPLES, `Use at most ${MAX_SAMPLES} tattoos`),
  // false: show the results only. true: also save the adjusted settings.
  save: z.boolean(),
});

/**
 * Prices the artist's past tattoos with their current settings and with
 * tuned ones, and on save writes the tuned style settings.
 */
export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.errors[0]?.message ?? "Invalid test" }, { status: 400 });
  }

  const [pricingConfig, styles] = await Promise.all([
    prisma.pricingConfig.findUnique({ where: { artistId } }),
    prisma.tattooStyle.findMany({ where: { artistId } }),
  ]);
  if (!pricingConfig) return NextResponse.json({ error: "Set your hourly rate first." }, { status: 400 });

  const report = runPriceTest(
    parsed.data.samples,
    { hourlyRate: pricingConfig.hourlyRate, minimumPrice: pricingConfig.minimumPrice, rangeSpreadPct: pricingConfig.rangeSpreadPct },
    styles.map((s) => ({ name: s.name, multiplier: s.multiplier })),
    pricingConfig.styleMultiplierMode
  );

  if (!parsed.data.save) return NextResponse.json({ report, saved: false });

  const byName = new Map(styles.map((s) => [s.name.toLowerCase(), s]));
  await prisma.$transaction(async (tx) => {
    for (const c of report.changes) {
      const row = byName.get(c.style.toLowerCase());
      if (row) await tx.tattooStyle.update({ where: { id: row.id }, data: { multiplier: c.after } });
      else await tx.tattooStyle.create({ data: { artistId, name: c.style, multiplier: c.after } });
    }
    await tx.priceTestRun.create({
      data: {
        artistId,
        sampleCount: report.results.length,
        avgOffBefore: report.avgOffBefore,
        avgOffAfter: report.avgOffAfter,
        inRangeBefore: report.inRangeBefore,
        inRangeAfter: report.inRangeAfter,
        results: JSON.parse(JSON.stringify({ results: report.results, changes: report.changes })),
        applied: true,
      },
    });
  });

  return NextResponse.json({ report, saved: true });
}
