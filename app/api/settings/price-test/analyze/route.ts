import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionArtistId } from "@/lib/auth";
import { analyzeInspirationImage } from "@/lib/aiAnalysis";
import { checkRateLimit } from "@/lib/rateLimit";

// Same limits as a client's request photo.
const MAX_BASE64_IMAGE_LENGTH = 8 * 1024 * 1024 * 1.4;
const IMAGE_DATA_URL = /^data:(image\/(?:jpeg|png|webp|heic|heif));base64,(.+)$/;

const Schema = z.object({
  imageDataUrl: z.string().max(MAX_BASE64_IMAGE_LENGTH, "That photo is too large").regex(IMAGE_DATA_URL, "Use a JPEG, PNG, WebP or HEIC photo"),
  placement: z.string().trim().min(1).max(60),
  sizeInches: z.number().positive().max(120).optional(),
  sizePreset: z.string().max(20).optional(),
});

// Each photo is a billed AI call. A full test is 10 photos; this leaves
// room to run it a few times an hour.
const RATE_LIMIT = 40;
const RATE_WINDOW_MS = 60 * 60 * 1000;

/**
 * One of the artist's past tattoos through the same analyzer a client's
 * request goes through. Returns only the style and the raw hours; the
 * pricing happens in /api/settings/price-test with the artist's settings.
 */
export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  if (!checkRateLimit(`price-test:${artistId}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return NextResponse.json({ error: "That's a lot of tests for one hour. Please try again later." }, { status: 429 });
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.errors[0]?.message ?? "Invalid tattoo" }, { status: 400 });
  }
  const { imageDataUrl, placement, sizeInches, sizePreset } = parsed.data;
  const match = imageDataUrl.match(IMAGE_DATA_URL)!;

  try {
    const ai = await analyzeInspirationImage({
      images: [{ mediaType: match[1] as "image/jpeg", base64Image: match[2] }],
      placement,
      sizeInches,
      sizePreset,
      description: "A finished tattoo the artist already did.",
    });
    return NextResponse.json({ style: ai.detectedStyle, rawHours: ai.estimatedHours });
  } catch (err) {
    console.error("Price test analysis failed:", err);
    return NextResponse.json({ error: "Couldn't read that photo. Please try again." }, { status: 502 });
  }
}
