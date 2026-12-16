import { NextRequest, NextResponse } from "next/server";
import { noteDeliveryProblem } from "@/lib/artistNotices";
import { cardDepositsOn } from "@/lib/stripeConnect";
import { prisma } from "@/lib/db";
import { sendHealedCheckInEmail, sendReminderEmail, sendReviewRequestEmail } from "@/lib/email";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { releaseExpiredFlashHolds } from "@/lib/flashHolds";
import { reminderText, textClient } from "@/lib/sms";
import { cardLink, cardStatus, getOrCreateCard, getProgram, HEALED_CHECK_IN_WINDOW_MS } from "@/lib/loyalty";
import {
  appUrl,
  calendarDaysUntil,
  clientLink,
  newClientToken,
  reminderDecision,
  REMINDER_DAY_OPTIONS,
  REVIEW_REQUEST_WINDOW_MS,
} from "@/lib/reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Daily job (vercel.json "crons"): emails appointment reminders on the days
 * each artist picked, review requests once a tattoo is done, and a
 * healed-up check-in some weeks later for artists who turned it on.
 *
 * Safe to run more than once a day: every send is claimed in the database
 * first (remindersSentDays / reviewRequestedAt / healedCheckInAt), so a repeat run — or anyone
 * else hitting this URL — can't send a client the same email twice. When
 * CRON_SECRET is set, Vercel sends it as a bearer token and everything
 * else is turned away.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  let remindersSent = 0;
  let reviewRequestsSent = 0;
  let healedCheckInsSent = 0;
  let failures = 0;

  // -- Flash bookings nobody confirmed or paid for ----------------------------
  // First, so a released booking doesn't also get a reminder.
  const flashHoldsReleased = await releaseExpiredFlashHolds({ now });

  // -- Reminders -----------------------------------------------------------
  const maxDays = Math.max(...REMINDER_DAY_OPTIONS);
  const upcoming = await prisma.appointment.findMany({
    where: {
      status: "SCHEDULED",
      confirmationStatus: { not: "RESCHEDULE_REQUESTED" },
      startTime: { gt: now, lt: new Date(now.getTime() + (maxDays + 1) * DAY_MS) },
    },
    include: { client: true, artist: { include: { bookingRules: true, pricingConfig: true } } },
  });

  for (const appt of upcoming) {
    const timeZone = appt.artist.timeZone ?? DEFAULT_TIME_ZONE;
    const decision = reminderDecision({
      startTime: appt.startTime,
      createdAt: appt.createdAt,
      now,
      timeZone,
      reminderDaysBefore: appt.artist.bookingRules?.reminderDaysBefore ?? [],
      remindersSentDays: appt.remindersSentDays,
    });
    if (decision.markSent.length === 0) continue;

    const token = appt.clientToken ?? newClientToken();
    const claimed = await prisma.appointment.updateMany({
      where: { id: appt.id, remindersSentDays: { equals: appt.remindersSentDays } },
      data: { remindersSentDays: [...appt.remindersSentDays, ...decision.markSent], clientToken: token },
    });
    if (claimed.count === 0 || !decision.send) continue;

    const depositDue =
      appt.type === "TATTOO" && !appt.depositPaid && appt.depositAmount != null && appt.depositAmount > 0
        ? {
            amount: appt.depositAmount,
            instructions: appt.artist.pricingConfig?.depositInstructions ?? null,
            payByCard: cardDepositsOn(appt.artist),
          }
        : null;

    try {
      await sendReminderEmail({
        to: appt.client.email,
        artistName: appt.artist.name,
        type: appt.type,
        startTime: appt.startTime,
        timeZone,
        daysUntil: calendarDaysUntil(appt.startTime, now, timeZone),
        confirmed: appt.confirmationStatus === "CONFIRMED",
        confirmUrl: clientLink(token),
        depositDue,
        log: { artistId: appt.artistId, clientId: appt.clientId, appointmentId: appt.id, kind: "REMINDER" },
      });
      remindersSent++;
    } catch (err) {
      failures++;
      console.error(`Failed to send reminder for appointment ${appt.id}:`, err);
      // Give the claim back so the next daily run tries again (it still
      // counts as due until the appointment). Conditional, so it can't undo
      // a later run's claim.
      await prisma.appointment
        .updateMany({
          where: { id: appt.id, remindersSentDays: { equals: [...appt.remindersSentDays, ...decision.markSent] } },
          data: { remindersSentDays: appt.remindersSentDays },
        })
        .catch((e) => console.error("Failed to release reminder claim:", e));
      await noteDeliveryProblem(
        appt.artistId,
        `A reminder email to ${appt.client.email} didn't go through. It will be tried again tomorrow.`,
        `/dashboard/clients/${appt.clientId}`
      );
    }
    // Clients who agreed to texts also get the reminder by text.
    await textClient({
      client: appt.client,
      body: reminderText({
        artistName: appt.artist.name,
        title: appt.type === "CONSULTATION" ? "Consultation" : "Tattoo appointment",
        startTime: appt.startTime,
        timeZone,
        link: clientLink(token),
      }),
      log: { artistId: appt.artistId, clientId: appt.clientId, appointmentId: appt.id, kind: "REMINDER" },
    });
  }

  // -- Review requests -----------------------------------------------------
  const finished = await prisma.appointment.findMany({
    where: {
      type: "TATTOO",
      status: { in: ["SCHEDULED", "COMPLETED"] },
      endTime: { lte: now, gt: new Date(now.getTime() - REVIEW_REQUEST_WINDOW_MS) },
      reviewRequestedAt: null,
      review: { is: null },
      artist: { bookingRules: { is: { sendReviewRequests: true } } },
    },
    include: { client: true, artist: true },
  });

  for (const appt of finished) {
    const token = appt.clientToken ?? newClientToken();
    const claimed = await prisma.appointment.updateMany({
      where: { id: appt.id, reviewRequestedAt: null },
      data: { reviewRequestedAt: now, clientToken: token },
    });
    if (claimed.count === 0) continue;

    try {
      await sendReviewRequestEmail({
        to: appt.client.email,
        artistName: appt.artist.name,
        reviewUrl: clientLink(token),
        log: { artistId: appt.artistId, clientId: appt.clientId, appointmentId: appt.id, kind: "REVIEW_REQUEST" },
      });
      reviewRequestsSent++;
    } catch (err) {
      failures++;
      console.error(`Failed to send review request for appointment ${appt.id}:`, err);
      // Tried again on the next run, while the review window is still open.
      await prisma.appointment
        .updateMany({ where: { id: appt.id, reviewRequestedAt: now }, data: { reviewRequestedAt: null } })
        .catch((e) => console.error("Failed to release review request claim:", e));
    }
  }

  // -- Healed-up check-ins -------------------------------------------------
  const programs = await prisma.loyaltyProgram.findMany({
    where: { healedCheckInWeeks: { not: null } },
    select: { artistId: true, healedCheckInWeeks: true },
  });

  for (const { artistId, healedCheckInWeeks } of programs) {
    const due = new Date(now.getTime() - healedCheckInWeeks! * 7 * DAY_MS);
    const healed = await prisma.appointment.findMany({
      where: {
        artistId,
        type: "TATTOO",
        status: { in: ["SCHEDULED", "COMPLETED"] },
        // Only tattoos that just crossed the line, so turning this on never
        // messages everyone tattooed months ago.
        endTime: { lte: due, gt: new Date(due.getTime() - HEALED_CHECK_IN_WINDOW_MS) },
        healedCheckInAt: null,
      },
      include: { client: true, artist: { select: { name: true, slug: true } } },
    });
    if (!healed.length) continue;
    const program = await getProgram(artistId);
    const notified = new Set<string>();

    for (const appt of healed) {
      const claimed = await prisma.appointment.updateMany({
        where: { id: appt.id, healedCheckInAt: null },
        data: { healedCheckInAt: now },
      });
      if (claimed.count === 0) continue;

      // One message per client per run, and none for someone who's already
      // booked their next visit. Email only: clients agreed to texts about
      // their appointments, and "book your next piece" is a sales message.
      if (notified.has(appt.clientId)) continue;
      notified.add(appt.clientId);
      const alreadyBooked = await prisma.appointment.count({
        where: { artistId, clientId: appt.clientId, status: "SCHEDULED", startTime: { gt: now } },
      });
      if (alreadyBooked > 0) continue;

      const bookingUrl = `${appUrl()}/a/${appt.artist.slug}`;
      const log = { artistId, clientId: appt.clientId, appointmentId: appt.id, kind: "HEALED_CHECK_IN" as const };
      try {
        let card: { toGo: number; rewardsReady: number; reward: string; url: string } | null = null;
        if (program.enabled) {
          const c = await getOrCreateCard(artistId, appt.clientId);
          const status = await cardStatus(c, program, now);
          card = { toGo: status.toGo, rewardsReady: status.rewardsReady, reward: program.reward, url: cardLink(c.token) };
        }
        await sendHealedCheckInEmail({
          to: appt.client.email,
          firstName: appt.client.name?.trim().split(/\s+/)[0] || null,
          artistName: appt.artist.name,
          bookingUrl,
          card,
          log,
        });
        healedCheckInsSent++;
      } catch (err) {
        failures++;
        console.error(`Failed to send healed-up check-in for appointment ${appt.id}:`, err);
        await prisma.appointment
          .updateMany({ where: { id: appt.id, healedCheckInAt: now }, data: { healedCheckInAt: null } })
          .catch((e) => console.error("Failed to release healed-up claim:", e));
      }
    }
  }

  return NextResponse.json({ flashHoldsReleased, remindersSent, reviewRequestsSent, healedCheckInsSent, failures });
}
