import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { BOOKABLE_STATUSES } from "@/lib/bookingStatus";
import { calculateDeposit } from "@/lib/pricingEngine";
import { acceptsClientBookings, STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";

/**
 * Unauthenticated lookup used by the /book/[id] page — clients don't have
 * accounts, so the submission's cuid is the only credential they carry (via
 * the emailed booking link). Only return fields safe to expose that way:
 * no client contact info, no other clients' data.
 */
export async function GET(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const submission = await prisma.submission.findUnique({
    where: { id: params.id },
    select: {
      id: true,
      status: true,
      placement: true,
      aiDetectedStyle: true,
      aiRawAnalysis: true,
      estimatedHours: true,
      estimatedPriceLow: true,
      estimatedPriceHigh: true,
      artistOverridePriceLow: true,
      artistOverridePriceHigh: true,
      artistOverrideHours: true,
      artist: {
        select: {
          pricingConfig: true,
          slug: true,
          stripeSubscriptionStatus: true,
          studio: STUDIO_COVER_SELECT,
          bookingRules: { select: { requireApprovalForAll: true } },
        },
      },
      appointment: {
        select: { startTime: true, type: true, depositPaid: true, depositAmount: true },
      },
    },
  });

  if (!submission) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // With "approve every estimate" on, a request waiting for the artist's
  // review shows no price, even to someone holding its link.
  // The same goes for any request the client was shown no price for when
  // they sent it (notes that tried to set the price, limits that couldn't be
  // checked, or no automatic estimate at all).
  const approvalForAll = submission.artist.bookingRules?.requireApprovalForAll === true;
  const raw = submission.aiRawAnalysis as { clientPriceHidden?: boolean } | null;
  const priceHidden =
    submission.status === "YELLOW_ARTIST_REVIEW" && (approvalForAll || raw?.clientPriceHidden === true);
  const priceLow = priceHidden ? null : submission.artistOverridePriceLow ?? submission.estimatedPriceLow;
  const artistOpen = acceptsClientBookings(submission.artist);

  return NextResponse.json({
    id: submission.id,
    status: submission.status,
    placement: submission.placement,
    detectedStyle: submission.aiDetectedStyle,
    hours: priceHidden ? null : submission.artistOverrideHours ?? submission.estimatedHours,
    priceLow,
    priceHigh: priceHidden ? null : submission.artistOverridePriceHigh ?? submission.estimatedPriceHigh,
    bookable:
      BOOKABLE_STATUSES.includes(submission.status) &&
      !(submission.status === "GREEN_AUTO_BOOKABLE" && approvalForAll) &&
      artistOpen,
    artistOpen,
    deposit:
      priceLow != null && submission.artist.pricingConfig
        ? {
            amount: calculateDeposit(submission.artist.pricingConfig, priceLow),
            instructions: submission.artist.pricingConfig.depositInstructions,
          }
        : null,
    appointment: submission.appointment
      ? {
          startTime: submission.appointment.startTime.toISOString(),
          type: submission.appointment.type,
          depositPaid: submission.appointment.depositPaid,
          depositAmount: submission.appointment.depositAmount,
        }
      : null,
  });
}
