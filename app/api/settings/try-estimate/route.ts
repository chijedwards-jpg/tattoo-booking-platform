import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { analyzeInspirationImage } from "@/lib/aiAnalysis";
import { quoteRequest } from "@/lib/quote";
import { checkRateLimit } from "@/lib/rateLimit";

// Same limits as a client's request.
const MAX_BASE64_IMAGE_LENGTH = 8 * 1024 * 1024 * 1.4;
const MAX_IMAGES = 5;
const IMAGE_DATA_URL = /^data:(image\/(?:jpeg|png|webp|heic|heif));base64,(.+)$/;

const Schema = z.object({
  imageDataUrls: z
    .array(z.string().max(MAX_BASE64_IMAGE_LENGTH, "That photo is too large").regex(IMAGE_DATA_URL, "Use a JPEG, PNG, WebP or HEIC photo"))
    .min(1, "Add a photo")
    .max(MAX_IMAGES),
  placement: z.string().trim().min(1).max(60),
  sizeInches: z.number().positive().max(120).optional(),
  sizePreset: z.string().max(20).optional(),
  referenceFreedom: z.number().min(0).max(100),
  description: z.string().trim().max(2000, "Please keep the notes under 2000 characters").optional(),
});

// Each try is a billed image analysis.
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60 * 60 * 1000;

/**
 * The artist's own test: runs a photo through exactly what a client's
 * request goes through, with the artist's current settings, and returns
 * what the client would be told. Nothing is saved and nobody is emailed.
 */
export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  if (!checkRateLimit(`try-estimate:${artistId}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return NextResponse.json({ error: "That's a lot of tries for one hour. Please try again later." }, { status: 429 });
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.errors[0]?.message ?? "Invalid request" }, { status: 400 });
  }
  const input = parsed.data;

  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    include: { pricingConfig: true, bookingRules: true, styles: true, restrictions: true },
  });
  if (!artist?.pricingConfig || !artist.bookingRules) {
    return NextResponse.json({ error: "Set your prices and booking rules first." }, { status: 400 });
  }

  const images = input.imageDataUrls.map((url) => {
    const m = url.match(IMAGE_DATA_URL)!;
    return { mediaType: m[1] as "image/jpeg", base64Image: m[2] };
  });

  let ai;
  try {
    ai = await analyzeInspirationImage({
      images,
      description: input.description,
      sizeInches: input.sizeInches,
      sizePreset: input.sizePreset,
      placement: input.placement,
      artistLimits: artist.restrictions.filter((r) => r.type !== "PLACEMENT").map((r) => r.value),
    });
  } catch (err) {
    console.error("Try-an-estimate analysis failed:", err);
    return NextResponse.json({ error: "Couldn't read that photo. Please try again." }, { status: 502 });
  }

  const styles = artist.styles.map((s) => ({ name: s.name, multiplier: s.multiplier }));
  const quote = quoteRequest(
    ai,
    { placement: input.placement, referenceFreedom: input.referenceFreedom },
    { pricing: artist.pricingConfig, rules: artist.bookingRules, styles, restrictions: artist.restrictions }
  );

  return NextResponse.json({
    routing: quote.routing,
    showClientPrice: quote.showClientPrice,
    priceLow: quote.estimate.priceLow,
    priceHigh: quote.estimate.priceHigh,
    hours: quote.estimate.adjustedHours,
    depositAmount: quote.depositAmount,
    appliedMinimum: quote.estimate.appliedMinimum,
    style: ai.detectedStyle,
    styleMultiplier: quote.estimate.styleMultiplierUsed,
    styleHasSetting: styles.some((s) => s.name.toLowerCase() === ai.detectedStyle.toLowerCase()),
    multiplierMode: artist.pricingConfig.styleMultiplierMode,
    complexity: ai.complexity,
    confidence: ai.confidence,
    reasons: quote.reasons,
  });
}
