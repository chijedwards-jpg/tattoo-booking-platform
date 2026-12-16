import { NextRequest, NextResponse } from "next/server";
import { noteDeliveryProblem } from "@/lib/artistNotices";
import { cardDepositsOn } from "@/lib/stripeConnect";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { BOOKABLE_STATUSES } from "@/lib/bookingStatus";
import { calculateDeposit } from "@/lib/pricingEngine";
import { fetchGoogleBusyIntervals, createGoogleCalendarEvent } from "@/lib/googleOAuth";
import { sendBookingConfirmationEmail, sendNewBookingToArtist } from "@/lib/email";
import { bookingConfirmationText, newBookingArtistText, textArtist, textClient } from "@/lib/sms";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { newClientToken, clientLink, appUrl } from "@/lib/reminders";
import { findOpenSlots } from "@/lib/slots";
import { acceptsClientBookings, NOT_TAKING_BOOKINGS_MESSAGE, STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";
import { bookWithArtistLock, SlotTakenError } from "@/lib/bookingLock";

class AlreadyBookedError extends Error {}
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

const BookingSchema = z.object({
  submissionId: z.string(),
  startTime: z.string(), // ISO string
  type: z.enum(["TATTOO", "CONSULTATION"]).default("TATTOO"),
});

/**
 * Books a slot directly — no payment processing happens here. Tattoo
 * appointments are created with depositPaid: false; the client pays the
 * artist directly (see PricingConfig.depositInstructions) and the artist
 * marks it received from the dashboard.
 */
export async function POST(req: NextRequest) {
  // No login on this endpoint, and every booking takes a real slot.
  if (!checkRateLimit(`appointments:${getClientIp(req)}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = BookingSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid booking request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { submissionId, type } = parsed.data;

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    omit: { inspirationImages: true },
    include: {
      client: true,
      artist: { include: { bookingRules: true, pricingConfig: true, availability: true, studio: STUDIO_COVER_SELECT } },
    },
  });

  if (!submission || !submission.artist.bookingRules || !submission.artist.pricingConfig) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }
  if (!acceptsClientBookings(submission.artist)) {
    return NextResponse.json({ error: NOT_TAKING_BOOKINGS_MESSAGE }, { status: 403 });
  }

  if (type === "CONSULTATION") {
    if (submission.status !== "RED_CONSULTATION_REQUIRED") {
      return NextResponse.json(
        { error: "This submission is not eligible for a consultation booking" },
        { status: 400 }
      );
    }
  } else if (!BOOKABLE_STATUSES.includes(submission.status)) {
    return NextResponse.json(
      { error: "This submission is not eligible for booking" },
      { status: 400 }
    );
  } else if (submission.status === "GREEN_AUTO_BOOKABLE" && submission.artist.bookingRules.requireApprovalForAll) {
    // The artist turned on "approve every estimate" after this came in.
    return NextResponse.json(
      { error: "Your artist reviews every request first. You'll get an email once it's approved." },
      { status: 400 }
    );
  }

  const durationMins =
    type === "CONSULTATION"
      ? submission.artist.bookingRules.consultationDurationMins
      : Math.round((submission.artistOverrideHours ?? submission.estimatedHours ?? 1) * 60);
  const startTime = new Date(parsed.data.startTime);
  const endTime = new Date(startTime.getTime() + durationMins * 60_000);

  // Only a time the booking page actually offers — inside the artist's
  // hours, ahead of the notice period, not over another booking or a day
  // off. Without this, anyone posting straight to this endpoint could book
  // 3am, a past date, or a blocked day. Same check as flash bookings.
  const { slots } = await findOpenSlots({
    artistId: submission.artistId,
    timeZone: submission.artist.timeZone,
    availability: submission.artist.availability,
    type,
    durationMins,
  });
  if (Number.isNaN(startTime.getTime()) || !slots.some((s) => s.start.getTime() === startTime.getTime())) {
    return NextResponse.json(
      { error: "That time is no longer available. Please pick another." },
      { status: 409 }
    );
  }

  // Same race-condition guard against the artist's Google Calendar — an
  // event created there between the client viewing slots and clicking book
  // shouldn't be silently double-booked. fetchGoogleBusyIntervals fails
  // open to [] (not connected, API error), so this is purely additive.
  const googleBusy = await fetchGoogleBusyIntervals(submission.artistId, startTime, endTime);
  const googleConflict = googleBusy.some((b) => startTime < b.end && endTime > b.start);
  if (googleConflict) {
    return NextResponse.json(
      { error: "That time is no longer available. Please pick another." },
      { status: 409 }
    );
  }

  let depositAmount: number | null = null;
  if (type === "TATTOO") {
    const priceLow = submission.artistOverridePriceLow ?? submission.estimatedPriceLow;
    depositAmount = priceLow != null ? calculateDeposit(submission.artist.pricingConfig, priceLow) : null;
  }

  // Clash check and save happen together, one booking per artist at a
  // time — see bookWithArtistLock. The status re-check covers the same
  // request being booked twice at once (two taps, two tabs).
  let appointment;
  try {
    appointment = await bookWithArtistLock(submission.artistId, { start: startTime, end: endTime }, async (tx) => {
      const claimed = await tx.submission.updateMany({
        where: { id: submission.id, status: submission.status },
        data: { status: "BOOKED" },
      });
      if (claimed.count === 0) throw new AlreadyBookedError();
      // A request holds one appointment at a time. An earlier one that was
      // cancelled (or a finished consultation) stays in the client's history
      // but lets go of the request, or this rebooking would be refused.
      await tx.appointment.updateMany({
        where: { submissionId: submission.id, status: { not: "SCHEDULED" } },
        data: { submissionId: null },
      });
      return tx.appointment.create({
        data: {
          artistId: submission.artistId,
          clientId: submission.clientId,
          submissionId: submission.id,
          type,
          startTime,
          endTime,
          depositAmount,
          clientToken: newClientToken(),
        },
      });
    });
  } catch (err) {
    if (err instanceof AlreadyBookedError) {
      return NextResponse.json({ error: "This request is already booked." }, { status: 409 });
    }
    if (err instanceof SlotTakenError) {
      return NextResponse.json(
        { error: "That time was just booked by someone else. Please pick another." },
        { status: 409 }
      );
    }
    throw err;
  }

  // Push the booking onto the artist's real Google Calendar, if connected —
  // this is the calendar artists actually see; the app has no calendar view
  // of its own. Fails open: a dead connection or API error shouldn't fail
  // a booking that already succeeded.
  try {
    const googleEventId = await createGoogleCalendarEvent(submission.artistId, {
      summary: `${type === "CONSULTATION" ? "Consultation" : "Tattoo appointment"} — ${submission.client.email}`,
      description: submission.placement ? `Placement: ${submission.placement}` : undefined,
      start: startTime,
      end: endTime,
    });
    if (googleEventId) {
      appointment = await prisma.appointment.update({ where: { id: appointment.id }, data: { googleEventId } });
    }
  } catch (err) {
    console.error("Failed to push appointment to Google Calendar:", err);
  }

  try {
    await sendBookingConfirmationEmail({
      to: submission.client.email,
      artistName: submission.artist.name,
      type,
      startTime,
      endTime,
      timeZone: submission.artist.timeZone ?? DEFAULT_TIME_ZONE,
      depositAmount,
      depositInstructions: submission.artist.pricingConfig.depositInstructions,
      confirmUrl: clientLink(appointment.clientToken!),
      consentUrl: (await prisma.consentForm.findFirst({ where: { artistId: submission.artistId, enabled: true }, select: { id: true } }))
        ? `${clientLink(appointment.clientToken!)}/consent`
        : null,
      payByCard: cardDepositsOn(submission.artist),
      log: {
        artistId: submission.artistId,
        clientId: submission.clientId,
        appointmentId: appointment.id,
        kind: "BOOKING_CONFIRMATION",
      },
    });
  } catch (err) {
    console.error("Failed to send booking confirmation email:", err);
    await noteDeliveryProblem(
      submission.artistId,
      `The booking confirmation email to ${submission.client.email} didn't go through. You may want to contact them.`,
      `/dashboard/submissions/${submission.id}`
    );
  }

  try {
    await sendNewBookingToArtist({
      to: submission.artist.email,
      client: { name: submission.client.name, email: submission.client.email },
      title: type === "CONSULTATION" ? "Consultation" : "Tattoo appointment",
      startTime,
      timeZone: submission.artist.timeZone ?? DEFAULT_TIME_ZONE,
      depositAmount,
      detailsUrl: `${appUrl()}/dashboard/submissions/${submission.id}`,
    });
  } catch (err) {
    console.error("Failed to email artist about new booking:", err);
    await noteDeliveryProblem(
      submission.artistId,
      `We couldn't email you about a new booking from ${submission.client.name || submission.client.email}.`,
      `/dashboard/submissions/${submission.id}`
    );
  }

  const artistTimeZone = submission.artist.timeZone ?? DEFAULT_TIME_ZONE;
  await textClient({
    client: submission.client,
    body: bookingConfirmationText({
      artistName: submission.artist.name,
      title: type === "CONSULTATION" ? "Consultation" : "Tattoo appointment",
      startTime,
      timeZone: artistTimeZone,
      link: clientLink(appointment.clientToken!),
    }),
    log: {
      artistId: submission.artistId,
      clientId: submission.clientId,
      appointmentId: appointment.id,
      kind: "BOOKING_CONFIRMATION",
    },
  });
  await textArtist(
    submission.artist.phone,
    newBookingArtistText({
      clientName: submission.client.name?.trim() || submission.client.email,
      title: type === "CONSULTATION" ? "Consultation" : "Tattoo appointment",
      startTime,
      timeZone: artistTimeZone,
      link: `${appUrl()}/dashboard/submissions/${submission.id}`,
    })
  );

  return NextResponse.json({ appointment });
}
