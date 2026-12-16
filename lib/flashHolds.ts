import { prisma } from "./db";
import { deleteGoogleCalendarEvent } from "./googleOAuth";
import { sendFlashHoldReleasedEmail } from "./email";
import { DEFAULT_TIME_ZONE } from "./timeZones";
import { appUrl } from "./reminders";
import { FLASH_HOLD_HOURS, flashHoldExpired } from "./flashHoldRule";

export { FLASH_HOLD_HOURS, flashHoldExpired };

/**
 * Lets go of flash bookings nobody stood behind: no deposit paid and the
 * "Confirm I'll be there" link never clicked within FLASH_HOLD_HOURS. The
 * slot opens again, a one-of-a-kind design goes back on the page, and the
 * client gets an email saying so (if the address was real, they can book
 * again). Anything the artist or client has acted on is left alone.
 *
 * Runs from the daily job for every artist, and for one artist whenever
 * their flash pages are opened or booked, so a held slot opens up as soon
 * as someone else wants it rather than at the next daily run.
 */
export async function releaseExpiredFlashHolds(opts: { artistId?: string; now?: Date } = {}): Promise<number> {
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - FLASH_HOLD_HOURS * 60 * 60 * 1000);

  const candidates = await prisma.appointment.findMany({
    where: {
      ...(opts.artistId ? { artistId: opts.artistId } : {}),
      status: "SCHEDULED",
      depositPaid: false,
      confirmationStatus: "PENDING",
      createdAt: { lte: cutoff },
      startTime: { gt: now },
      submission: { is: { flashDesignId: { not: null } } },
    },
    select: {
      id: true,
      artistId: true,
      clientId: true,
      startTime: true,
      googleEventId: true,
      submissionId: true,
      createdAt: true,
      status: true,
      depositPaid: true,
      confirmationStatus: true,
      client: { select: { email: true } },
      artist: { select: { name: true, slug: true, timeZone: true } },
      submission: { select: { flashDesignId: true, flashDesign: { select: { oneOff: true } } } },
    },
    take: 200,
  });

  let released = 0;
  for (const appt of candidates) {
    if (!flashHoldExpired(appt, now)) continue;
    const flashDesignId = appt.submission?.flashDesignId ?? null;

    const done = await prisma.$transaction(async (tx) => {
      // Conditional, so a deposit paid or a confirm click a moment ago wins.
      const cancelled = await tx.appointment.updateMany({
        where: { id: appt.id, status: "SCHEDULED", depositPaid: false, confirmationStatus: "PENDING" },
        data: { status: "CANCELLED", submissionId: null },
      });
      if (cancelled.count === 0) return false;
      if (appt.submissionId) {
        await tx.submission.update({ where: { id: appt.submissionId }, data: { status: "DECLINED" } });
      }
      if (flashDesignId && appt.submission?.flashDesign?.oneOff) {
        await tx.flashDesign.updateMany({ where: { id: flashDesignId }, data: { claimedAt: null } });
      }
      return true;
    });
    if (!done) continue;
    released++;

    if (appt.googleEventId) {
      await deleteGoogleCalendarEvent(appt.artistId, appt.googleEventId).catch((err) =>
        console.error("Failed to remove a released flash hold from Google Calendar:", err)
      );
    }
    try {
      await sendFlashHoldReleasedEmail({
        to: appt.client.email,
        artistName: appt.artist.name,
        startTime: appt.startTime,
        timeZone: appt.artist.timeZone ?? DEFAULT_TIME_ZONE,
        flashUrl: flashDesignId ? `${appUrl()}/a/${appt.artist.slug}/flash/${flashDesignId}` : null,
        log: { artistId: appt.artistId, clientId: appt.clientId, appointmentId: appt.id, kind: "APPOINTMENT_CANCELLED" },
      });
    } catch (err) {
      console.error(`Failed to email client about released flash hold ${appt.id}:`, err);
    }
  }
  return released;
}
