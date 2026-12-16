import { NextRequest, NextResponse } from "next/server";
import { noteDeliveryProblem } from "@/lib/artistNotices";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { analyzeInspirationImage } from "@/lib/aiAnalysis";
import { quoteRequest } from "@/lib/quote";
import { sendSubmissionReceivedEmail, sendNewRequestToArtist } from "@/lib/email";
import { newRequestArtistText, textArtist } from "@/lib/sms";
import { appUrl } from "@/lib/reminders";
import { acceptsClientBookings, NOT_TAKING_BOOKINGS_MESSAGE, STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { INVITE_COOKIE, recordInvite } from "@/lib/loyalty";
import { findOrCreateClientFromForm } from "@/lib/clientRecord";

// ~8MB of actual image data, base64-encoded (base64 runs ~4/3 the size of
// the original bytes) — generous for a phone photo, but bounds how much a
// single request can push through a billed Gemini call and into a Postgres
// row (inspirationImages is stored as plain text, not a file upload).
const MAX_BASE64_IMAGE_LENGTH = 8 * 1024 * 1024 * 1.4;
const MAX_IMAGES = 5;

// The formats the request form offers (HEIC straight from iPhones), all of
// which the image analyzer reads. Anything else (GIFs, SVGs) used to get
// "analyzed" anyway and priced as an invented tattoo.
const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp|heic|heif);base64,/;

const SubmissionSchema = z.object({
  artistSlug: z.string().max(100),
  clientEmail: z.string().trim().email("Please enter a valid email").max(200),
  // Empty strings from an untouched form field mean "not given".
  clientName: z.string().trim().max(100).optional().transform((s) => s || undefined),
  clientPhone: z.string().trim().max(30).optional().transform((s) => s || undefined),
  // The "text me about my appointment" box. Missing from older pages.
  textConsent: z.boolean().optional(),

  // data:image/jpeg;base64,... — sent straight from the browser's file input
  inspirationImageDataUrls: z
    .array(
      z
        .string()
        .max(MAX_BASE64_IMAGE_LENGTH, "Image is too large")
        .regex(IMAGE_DATA_URL, "Please upload a JPEG, PNG, WebP or HEIC photo")
    )
    .min(1)
    .max(MAX_IMAGES),
  placement: z.string().trim().min(1).max(60),
  sizeInches: z.number().positive("Size must be more than 0 inches").max(120).optional(),
  sizePreset: z.string().max(20).optional(),
  referenceFreedom: z.number().min(0).max(100),
  description: z.string().trim().max(2000, "Please keep your notes under 2000 characters").optional(),
});

// Each submission triggers a billed Gemini call and an email send, and the
// endpoint has no auth — without a limit, a script could run up API costs
// and spam every artist's dashboard with fake requests.
const RATE_LIMIT = 8;

// Two Gemini tries of up to 20 seconds each, plus saving and emails.
export const maxDuration = 60;
const RATE_WINDOW_MS = 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  if (!checkRateLimit(`submissions:${getClientIp(req)}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = SubmissionSchema.safeParse(body);

  if (!parsed.success) {
    // The first message is written for the client — the form shows it as is.
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid submission", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;

  // --- Look up artist + config -------------------------------------------

  const artist = await prisma.artist.findUnique({
    where: { slug: input.artistSlug },
    include: { pricingConfig: true, bookingRules: true, styles: true, restrictions: true, studio: STUDIO_COVER_SELECT },
  });

  if (!artist || !artist.pricingConfig || !artist.bookingRules) {
    return NextResponse.json(
      { error: "Artist not found or not fully configured" },
      { status: 404 }
    );
  }
  // Checked before the image analysis, which costs money per call.
  if (!acceptsClientBookings(artist)) {
    return NextResponse.json({ error: NOT_TAKING_BOOKINGS_MESSAGE }, { status: 403 });
  }

  // --- Parse the data URL into base64 + media type ------------------------

  const images = [];
  for (const dataUrl of input.inspirationImageDataUrls) {
    const match = dataUrl.match(/^data:(image\/\w+);base64,(.+)$/);
    if (!match) {
      return NextResponse.json({ error: "Invalid image data" }, { status: 400 });
    }
    images.push({
      mediaType: match[1] as "image/jpeg" | "image/png" | "image/webp" | "image/heic" | "image/heif",
      base64Image: match[2],
    });
  }

  // --- Run image analysis ------------------------------------------------------

  // If the photo read fails (Google down, a timeout, a reply that doesn't
  // make sense), the request is still saved: it goes to the artist to price
  // by hand instead of making the client fill the whole form in again.
  let aiResult: Awaited<ReturnType<typeof analyzeInspirationImage>> | null = null;
  try {
    aiResult = await analyzeInspirationImage({
      images,
      description: input.description,
      sizeInches: input.sizeInches,
      sizePreset: input.sizePreset,
      placement: input.placement,
      artistLimits: artist.restrictions.filter((r) => r.type !== "PLACEMENT").map((r) => r.value),
    });
  } catch (err) {
    console.error("Image analysis failed, saving the request for the artist to price:", err);
  }

  // --- Price, routing and deposit (shared with the artist's Try an estimate page)

  const quote = aiResult
    ? quoteRequest(
        aiResult,
        { placement: input.placement, referenceFreedom: input.referenceFreedom },
        {
          pricing: artist.pricingConfig,
          rules: artist.bookingRules,
          styles: artist.styles.map((s) => ({ name: s.name, multiplier: s.multiplier })),
          restrictions: artist.restrictions,
        }
      )
    : null;
  const estimate = quote?.estimate ?? null;
  const routing = quote?.routing ?? "YELLOW_ARTIST_REVIEW";
  const showClientPrice = quote?.showClientPrice ?? false;

  // --- Find or create client ----------------------------------------------
  // Only now that the request is valid and analyzed — a rejected request
  // shouldn't leave a client with no requests in the artist's Clients list.

  const client = await findOrCreateClientFromForm(prisma, {
    email: input.clientEmail,
    name: input.clientName,
    phone: input.clientPhone,
    textConsent: input.textConsent,
  });

  // A friend who came in through a client's invite link earns that client a
  // stamp once this friend's first tattoo is done.
  await recordInvite({ artistId: artist.id, clientId: client.id, code: req.cookies.get(INVITE_COOKIE)?.value });

  // --- Save submission ------------------------------------------------------

  const submission = await prisma.submission.create({
    data: {
      artistId: artist.id,
      clientId: client.id,
      inspirationImages: input.inspirationImageDataUrls,
      description: input.description,
      placement: input.placement,
      sizeInches: input.sizeInches,
      sizePreset: input.sizePreset,
      referenceFreedom: input.referenceFreedom,

      aiDetectedStyle: aiResult?.detectedStyle,
      aiComplexity: aiResult?.complexity,
      aiEstimatedHours: aiResult?.estimatedHours,
      aiConfidence: aiResult?.confidence,
      aiColorVsBW: aiResult?.colorVsBW,
      aiRawAnalysis: aiResult
        ? {
            needsConsultation: aiResult.needsConsultation,
            consultationReason: aiResult.consultationReason,
            notesFlagged: aiResult.notesFlagged,
            limitsMatched: aiResult.limitsMatched ?? null,
            // The client wasn't shown a price, so the booking link hides it too.
            clientPriceHidden: !showClientPrice,
          }
        : { aiFailed: true, clientPriceHidden: true },

      estimatedPriceLow: estimate?.priceLow,
      estimatedPriceHigh: estimate?.priceHigh,
      estimatedHours: estimate?.adjustedHours,

      status: routing,
    },
  });

  // Fire-and-forget-but-logged: a flaky email provider shouldn't turn a
  // successful submission into a 502 for the client.
  try {
    await sendSubmissionReceivedEmail({
      to: client.email,
      artistName: artist.name,
      status: routing,
      priceLow: showClientPrice ? estimate?.priceLow : null,
      priceHigh: showClientPrice ? estimate?.priceHigh : null,
      log: { artistId: artist.id, clientId: client.id, kind: "REQUEST_RECEIVED" },
    });
  } catch (err) {
    console.error("Failed to send submission-received email:", err);
    await noteDeliveryProblem(
      artist.id,
      `The "request received" email to ${client.email} didn't go through. They may not know their request arrived.`,
      `/dashboard/submissions/${submission.id}`
    );
  }

  // GREEN requests reach the artist as a booking (see /api/appointments);
  // these two need the artist to know now.
  if (routing === "YELLOW_ARTIST_REVIEW" || routing === "RED_CONSULTATION_REQUIRED") {
    try {
      await sendNewRequestToArtist({
        to: artist.email,
        client: { name: client.name, email: client.email },
        status: routing,
        priceLow: estimate?.priceLow,
        priceHigh: estimate?.priceHigh,
        placement: input.placement,
        estimateFailed: !aiResult,
        requestUrl: `${appUrl()}/dashboard/submissions/${submission.id}`,
      });
    } catch (err) {
      console.error("Failed to email artist about new request:", err);
      await noteDeliveryProblem(
        artist.id,
        `We couldn't email you about a new request from ${client.name?.trim() || client.email}.`,
        `/dashboard/submissions/${submission.id}`
      );
    }
    await textArtist(
      artist.phone,
      newRequestArtistText({
        clientName: client.name?.trim() || client.email,
        needsConsultation: routing === "RED_CONSULTATION_REQUIRED",
        link: `${appUrl()}/dashboard/submissions/${submission.id}`,
      }),
      {
        artistId: artist.id,
        about: `a new request from ${client.name?.trim() || client.email}`,
        link: `/dashboard/submissions/${submission.id}`,
      }
    );
  }

  return NextResponse.json({
    submissionId: submission.id,
    status: routing,
    estimate: showClientPrice && estimate && quote
      ? {
          priceLow: estimate.priceLow,
          priceHigh: estimate.priceHigh,
          hours: estimate.adjustedHours,
        }
      : null,
    deposit: showClientPrice && quote
      ? {
          amount: quote.depositAmount,
          instructions: artist.pricingConfig.depositInstructions,
        }
      : null,
    detectedStyle: aiResult?.detectedStyle ?? null,
  });
}
