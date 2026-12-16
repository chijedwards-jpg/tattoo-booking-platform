import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { findOpenSlots } from "@/lib/slots";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { acceptsClientBookings, NOT_TAKING_BOOKINGS_MESSAGE, STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";

export async function GET(req: NextRequest) {
  // Each lookup can ask Google Calendar for busy times, so keep a script
  // from burning through the artist's Google quota.
  if (!checkRateLimit(`availability:${getClientIp(req)}`, 60, 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit." }, { status: 429 });
  }

  const submissionId = req.nextUrl.searchParams.get("submissionId");
  const type = req.nextUrl.searchParams.get("type") === "consultation" ? "CONSULTATION" : "TATTOO";

  if (!submissionId) {
    return NextResponse.json({ error: "submissionId is required" }, { status: 400 });
  }

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    // Never the stored photos: this runs on every time-picker load.
    omit: { inspirationImages: true },
    include: { artist: { include: { availability: true, bookingRules: true, studio: STUDIO_COVER_SELECT } } },
  });

  if (!submission || !submission.artist.bookingRules) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }
  if (!acceptsClientBookings(submission.artist)) {
    return NextResponse.json({ error: NOT_TAKING_BOOKINGS_MESSAGE }, { status: 403 });
  }

  const durationMins =
    type === "CONSULTATION"
      ? submission.artist.bookingRules.consultationDurationMins
      : Math.round((submission.artistOverrideHours ?? submission.estimatedHours ?? 1) * 60);

  const { slots, timeZone } = await findOpenSlots({
    artistId: submission.artistId,
    timeZone: submission.artist.timeZone,
    availability: submission.artist.availability,
    type,
    durationMins,
  });

  return NextResponse.json({
    durationMins,
    timeZone,
    slots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })),
  });
}
