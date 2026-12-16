import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isFlashBookable } from "@/lib/flash";
import { releaseExpiredFlashHolds } from "@/lib/flashHolds";
import { findOpenSlots } from "@/lib/slots";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { acceptsClientBookings, NOT_TAKING_BOOKINGS_MESSAGE, STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  // Each lookup can ask Google Calendar for busy times, so keep a script
  // from burning through the artist's Google quota.
  if (!checkRateLimit(`flash-availability:${getClientIp(req)}`, 60, 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit." }, { status: 429 });
  }

  const owner = await prisma.flashDesign.findUnique({ where: { id: params.id }, select: { artistId: true } });
  if (owner) await releaseExpiredFlashHolds({ artistId: owner.artistId });

  const design = await prisma.flashDesign.findUnique({
    where: { id: params.id },
    select: {
      active: true,
      oneOff: true,
      claimedAt: true,
      durationMins: true,
      artist: {
        select: { id: true, slug: true, stripeSubscriptionStatus: true, studio: STUDIO_COVER_SELECT, timeZone: true, availability: true },
      },
    },
  });
  if (!design || !isFlashBookable(design)) {
    return NextResponse.json({ error: "This design isn't available" }, { status: 404 });
  }
  if (!acceptsClientBookings(design.artist)) {
    return NextResponse.json({ error: NOT_TAKING_BOOKINGS_MESSAGE }, { status: 403 });
  }

  const { slots, timeZone } = await findOpenSlots({
    artistId: design.artist.id,
    timeZone: design.artist.timeZone,
    availability: design.artist.availability,
    type: "TATTOO",
    durationMins: design.durationMins,
  });

  return NextResponse.json({
    timeZone,
    slots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })),
  });
}
