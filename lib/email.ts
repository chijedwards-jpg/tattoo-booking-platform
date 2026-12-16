import { Resend } from "resend";
import type { MessageKind } from "@prisma/client";
import { prisma } from "./db";
import { googleCalendarUrl } from "./googleCalendar";

/**
 * Who a client email belongs to, so it lands in that client's message
 * history (MessageLog) on the artist's dashboard.
 */
export type MessageLogContext = {
  artistId: string;
  clientId: string;
  appointmentId?: string | null;
  kind: MessageKind;
};

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Writing the history row must never break the send it describes.
async function logMessage(
  log: MessageLogContext,
  params: { to: string; subject: string },
  status: "SENT" | "FAILED" | "SKIPPED",
  error?: string
) {
  try {
    await prisma.messageLog.create({
      data: {
        artistId: log.artistId,
        clientId: log.clientId,
        appointmentId: log.appointmentId ?? null,
        kind: log.kind,
        to: params.to,
        subject: params.subject,
        status,
        error: error?.slice(0, 500) ?? null,
      },
    });
  } catch (err) {
    console.error("Failed to record message history:", err);
  }
}

function button(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;background:#9b2c2c;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600;">${label}</a>`;
}

/**
 * Shared send path for every transactional email in this file. Centralizes
 * two things worth getting right exactly once rather than per-callsite:
 *  - the SDK resolves with { data, error } on API failures (bad key,
 *    unverified sending domain, etc.) instead of rejecting, so an unchecked
 *    `error` field means a silently-lost email with nothing for a caller to
 *    catch.
 *  - no RESEND_API_KEY shouldn't break the feature it's attached to (a
 *    submission, a booking) — it should just skip the email and say why.
 */
async function send(params: { to: string; subject: string; html: string; log?: MessageLogContext }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn(`RESEND_API_KEY is not set — skipping email to ${params.to}: ${params.subject}`);
    if (params.log) await logMessage(params.log, params, "SKIPPED", "No email provider configured");
    return;
  }

  const resend = new Resend(apiKey);
  let error: { message: string } | null;
  try {
    ({ error } = await resend.emails.send({
      // `||` deliberately, not `??` — RESEND_FROM_EMAIL="" (unset in .env,
      // copied verbatim from .env.example) must also fall back to the
      // default, not send with an empty from address.
      from: process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev",
      to: params.to,
      subject: params.subject,
      html: params.html,
    }));
  } catch (err) {
    error = { message: err instanceof Error ? err.message : String(err) };
  }

  if (error) {
    if (params.log) await logMessage(params.log, params, "FAILED", error.message);
    throw new Error(`Resend API error: ${error.message}`);
  }
  if (params.log) await logMessage(params.log, params, "SENT");
}

function fmtDateTime(d: Date, timeZone: string): string {
  return d.toLocaleString("en-US", {
    timeZone,
    timeZoneName: "short",
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// ---------------------------------------------------------------------------
// Submission received — the only immediate confirmation a client gets for
// YELLOW/RED outcomes, since GREEN is the one case where they're already
// looking at a live booking screen in the same session.
// ---------------------------------------------------------------------------

const STATUS_COPY: Record<
  "GREEN_AUTO_BOOKABLE" | "YELLOW_ARTIST_REVIEW" | "RED_CONSULTATION_REQUIRED",
  (artistName: string) => string
> = {
  GREEN_AUTO_BOOKABLE: () => "Your estimate is ready — you can pick a time right now.",
  YELLOW_ARTIST_REVIEW: (artistName) =>
    `${artistName} will take a quick look before confirming a price. You'll hear back by email.`,
  RED_CONSULTATION_REQUIRED: () =>
    "This one needs a quick consultation before pricing — you can book that now.",
};

export async function sendSubmissionReceivedEmail(params: {
  to: string;
  artistName: string;
  status: "GREEN_AUTO_BOOKABLE" | "YELLOW_ARTIST_REVIEW" | "RED_CONSULTATION_REQUIRED";
  priceLow?: number | null;
  priceHigh?: number | null;
  log?: MessageLogContext;
}) {
  const { to, artistName, status, priceLow, priceHigh, log } = params;
  const hasRange = priceLow != null && priceHigh != null;

  await send({
    to,
    log,
    subject: `${artistName} received your tattoo request`,
    html: `
      <p>Thanks for your tattoo request to ${escapeHtml(artistName)}.</p>
      ${
        hasRange
          ? `<p>Estimated price: <strong>$${priceLow!.toFixed(0)}&ndash;$${priceHigh!.toFixed(0)}</strong></p>`
          : ""
      }
      <p>${STATUS_COPY[status](escapeHtml(artistName))}</p>
    `,
  });
}

// ---------------------------------------------------------------------------
// Booking confirmation — fires once a slot (tattoo or consultation) is
// actually booked, independent of whether the client is still looking at
// the confirmation screen that triggered it.
// ---------------------------------------------------------------------------

export async function sendBookingConfirmationEmail(params: {
  to: string;
  artistName: string;
  type: "TATTOO" | "CONSULTATION";
  startTime: Date;
  endTime: Date;
  timeZone: string;
  depositAmount?: number | null;
  depositInstructions?: string | null;
  confirmUrl: string;
  /** The artist takes card deposits: link to the appointment page's pay button. */
  payByCard?: boolean;
  /** The artist asks for a signed consent form: link to the signing page. */
  consentUrl?: string | null;
  /** A flash booking: the hold lasts this many hours unless confirmed or paid. */
  holdHours?: number | null;
  log?: MessageLogContext;
}) {
  const {
    to,
    artistName,
    type,
    startTime,
    endTime,
    timeZone,
    depositAmount,
    depositInstructions,
    confirmUrl,
    payByCard,
    consentUrl,
    holdHours,
    log,
  } = params;
  const label = type === "TATTOO" ? "tattoo appointment" : "consultation";
  const calendarUrl = googleCalendarUrl({
    title: type === "TATTOO" ? "Tattoo appointment" : "Consultation",
    start: startTime,
    end: endTime,
  });

  const depositBlock =
    type === "TATTOO" && depositAmount != null && depositAmount > 0
      ? `
        <p><strong>Deposit due: $${depositAmount.toFixed(0)}</strong></p>
        ${payByCard ? `<p>${button(confirmUrl, "Pay deposit by card")}</p>` : ""}
        <p>${
          depositInstructions
            ? escapeHtml(depositInstructions)
            : payByCard
              ? ""
              : "Your artist will follow up with payment details."
        }</p>
        <p style="color:#666;font-size:13px;">Your slot is held, but not confirmed until the artist marks your deposit as received.</p>
      `
      : "";

  await send({
    to,
    log,
    subject: `You're booked with ${artistName}`,
    html: `
      <p>You're booked for a ${label} with ${escapeHtml(artistName)}.</p>
      <p><strong>${fmtDateTime(startTime, timeZone)}</strong></p>
      <p>${button(confirmUrl, "Confirm I'll be there")}</p>
      ${
        holdHours
          ? `<p><strong>Please confirm or pay your deposit within ${holdHours} hours to keep this time.</strong> If neither happens, the time is opened up again for other clients.</p>`
          : ""
      }
      <p style="color:#666;font-size:13px;">Can't make it? <a href="${confirmUrl}">Let ${escapeHtml(artistName)} know you need to reschedule</a>.</p>
      <p><a href="${calendarUrl}">Add to Google Calendar</a></p>
      ${depositBlock}
      ${
        consentUrl && type === "TATTOO"
          ? `<p>${escapeHtml(artistName)} asks you to <a href="${consentUrl}">sign their consent form</a> before your appointment.</p>`
          : ""
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Reminder — sent by the daily cron (app/api/cron/reminders) on the days
// the artist picked in settings. Asks for a confirmation until the client
// has given one.
// ---------------------------------------------------------------------------

export async function sendReminderEmail(params: {
  to: string;
  artistName: string;
  type: "TATTOO" | "CONSULTATION";
  startTime: Date;
  timeZone: string;
  daysUntil: number;
  confirmed: boolean;
  confirmUrl: string;
  depositDue?: { amount: number; instructions: string | null; payByCard?: boolean } | null;
  log?: MessageLogContext;
}) {
  const { to, artistName, type, startTime, timeZone, daysUntil, confirmed, confirmUrl, depositDue, log } = params;
  const label = type === "TATTOO" ? "tattoo appointment" : "consultation";
  const when = daysUntil <= 0 ? "today" : daysUntil === 1 ? "tomorrow" : `in ${daysUntil} days`;

  const confirmBlock = confirmed
    ? `<p>You've confirmed. See you then! Need to change it? <a href="${confirmUrl}">Let ${escapeHtml(artistName)} know</a>.</p>`
    : `
      <p>${button(confirmUrl, "Confirm I'll be there")}</p>
      <p style="color:#666;font-size:13px;">Can't make it? <a href="${confirmUrl}">Ask to reschedule</a>.</p>
    `;

  const depositBlock = depositDue
    ? `<p><strong>Your $${depositDue.amount.toFixed(0)} deposit hasn't been marked received yet.</strong> ${
        depositDue.instructions ? escapeHtml(depositDue.instructions) : ""
      }${depositDue.payByCard ? ` <a href="${confirmUrl}">Pay it by card</a>.` : ""}</p>`
    : "";

  await send({
    to,
    log,
    subject: `Reminder: your ${label} with ${artistName} is ${when}`,
    html: `
      <p>Your ${label} with ${escapeHtml(artistName)} is ${when}:</p>
      <p><strong>${fmtDateTime(startTime, timeZone)}</strong></p>
      ${confirmBlock}
      ${depositBlock}
    `,
  });
}

// ---------------------------------------------------------------------------
// Review request — sent by the daily cron once a tattoo appointment is over.
// ---------------------------------------------------------------------------

export async function sendReviewRequestEmail(params: {
  to: string;
  artistName: string;
  reviewUrl: string;
  log?: MessageLogContext;
}) {
  const { to, artistName, reviewUrl, log } = params;
  await send({
    to,
    log,
    subject: `How was your tattoo with ${artistName}?`,
    html: `
      <p>Thanks for getting tattooed with ${escapeHtml(artistName)}! How did it go?</p>
      <p>${button(reviewUrl, "Leave a quick review")}</p>
      <p style="color:#666;font-size:13px;">It takes under a minute and helps ${escapeHtml(artistName)} a lot.</p>
    `,
  });
}

export async function sendHealedCheckInEmail(params: {
  to: string;
  firstName: string | null;
  artistName: string;
  bookingUrl: string;
  card: { toGo: number; rewardsReady: number; reward: string; url: string } | null;
  log?: MessageLogContext;
}) {
  const { to, firstName, artistName, bookingUrl, card, log } = params;
  const cardLine = card
    ? card.rewardsReady > 0
      ? `Your loyalty card is full, so your reward is waiting: ${escapeHtml(card.reward)}.`
      : `You're ${card.toGo} ${card.toGo === 1 ? "stamp" : "stamps"} away from ${escapeHtml(card.reward.toLowerCase())}.`
    : null;
  await send({
    to,
    log,
    subject: "You should be all healed up",
    html: `
      <p>Hi${firstName ? ` ${escapeHtml(firstName)}` : ""}, you should be all healed up by now. Hope you love how it turned out!</p>
      <p>Ready for your next piece? ${escapeHtml(artistName)} would love to see you again.</p>
      <p>${button(bookingUrl, "Book your next piece")}</p>
      ${cardLine ? `<p>${cardLine} <a href="${card!.url}">See your card</a></p>` : ""}
    `,
  });
}

// ---------------------------------------------------------------------------
// Artist decisions on a request the client is waiting on. Without these the
// client never hears back.
// ---------------------------------------------------------------------------

export async function sendConsultationRequiredEmail(params: {
  to: string;
  artistName: string;
  bookingUrl: string;
  log?: MessageLogContext;
}) {
  const { to, artistName, bookingUrl, log } = params;
  await send({
    to,
    log,
    subject: `${artistName} would like a quick consultation first`,
    html: `
      <p>${escapeHtml(artistName)} looked at your tattoo request and would like a short consultation before giving you a price.</p>
      <p>${button(bookingUrl, "Book a consultation")}</p>
    `,
  });
}

export async function sendRequestDeclinedEmail(params: { to: string; artistName: string; log?: MessageLogContext }) {
  const { to, artistName, log } = params;
  await send({
    to,
    log,
    subject: `An update on your tattoo request to ${artistName}`,
    html: `
      <p>Thanks for your interest. Unfortunately ${escapeHtml(artistName)} isn't able to take on this tattoo request.</p>
      <p style="color:#666;font-size:13px;">You're welcome to send a different idea any time.</p>
    `,
  });
}

export async function sendAppointmentCancelledEmail(params: {
  to: string;
  artistName: string;
  type: "TATTOO" | "CONSULTATION";
  startTime: Date;
  timeZone: string;
  rebookUrl: string;
  log?: MessageLogContext;
}) {
  const { to, artistName, type, startTime, timeZone, rebookUrl, log } = params;
  const label = type === "TATTOO" ? "tattoo appointment" : "consultation";
  await send({
    to,
    log,
    subject: `Your ${label} with ${artistName} was cancelled`,
    html: `
      <p>Your ${label} with ${escapeHtml(artistName)} on <strong>${fmtDateTime(startTime, timeZone)}</strong> has been cancelled.</p>
      <p>You can pick a new time whenever you're ready:</p>
      <p>${button(rebookUrl, "Pick a new time")}</p>
    `,
  });
}

export async function sendFlashHoldReleasedEmail(params: {
  to: string;
  artistName: string;
  startTime: Date;
  timeZone: string;
  flashUrl: string | null;
  log?: MessageLogContext;
}) {
  const { to, artistName, startTime, timeZone, flashUrl, log } = params;
  await send({
    to,
    log,
    subject: `Your flash booking with ${artistName} was released`,
    html: `
      <p>Your flash tattoo booking with ${escapeHtml(artistName)} on <strong>${fmtDateTime(startTime, timeZone)}</strong> wasn't confirmed and has no deposit paid, so the time has been opened up again.</p>
      ${flashUrl ? `<p>If you still want it, you can book again:</p><p>${button(flashUrl, "Book again")}</p>` : ""}
    `,
  });
}

// ---------------------------------------------------------------------------
// Reschedule request — goes to the artist, not the client, when a client
// says through their link that they can't make it.
// ---------------------------------------------------------------------------

export async function sendRescheduleRequestToArtist(params: {
  to: string;
  clientLabel: string;
  startTime: Date;
  timeZone: string;
  note: string | null;
  clientPageUrl: string;
}) {
  const { to, clientLabel, startTime, timeZone, note, clientPageUrl } = params;
  await send({
    to,
    subject: `${clientLabel} needs to reschedule`,
    html: `
      <p>${escapeHtml(clientLabel)} asked to reschedule their appointment on <strong>${fmtDateTime(startTime, timeZone)}</strong>.</p>
      ${note ? `<p>Their message: &ldquo;${escapeHtml(note)}&rdquo;</p>` : ""}
      <p>The appointment is still on your calendar. Cancel it from their client page once you've sorted out a new time.</p>
      <p><a href="${clientPageUrl}">Open their client page</a></p>
    `,
  });
}

// ---------------------------------------------------------------------------
// Approval — fires after an artist approves a YELLOW/RED-reviewed
// submission; it's the only way the client finds out their booking link is
// now live, since they've long since left the intake flow by the time a
// human reviews it.
// ---------------------------------------------------------------------------

export async function sendApprovalEmail(params: {
  to: string;
  artistName: string;
  priceLow: number;
  priceHigh: number;
  bookingUrl: string;
  log?: MessageLogContext;
}) {
  const { to, artistName, priceLow, priceHigh, bookingUrl, log } = params;

  await send({
    to,
    log,
    subject: `${artistName} approved your tattoo estimate`,
    html: `
      <p>Good news — ${escapeHtml(artistName)} reviewed your tattoo request and approved an estimate of <strong>$${priceLow.toFixed(0)}&ndash;$${priceHigh.toFixed(0)}</strong>.</p>
      <p><a href="${bookingUrl}">Pick a time to book your appointment</a>.</p>
    `,
  });
}

// ---------------------------------------------------------------------------
// Artist notifications — the artist's side of the same events. Without
// these an artist only finds out about a request that's waiting on them, or
// a new booking, by opening the dashboard.
// ---------------------------------------------------------------------------

export async function sendPasswordResetEmail(params: { to: string; resetUrl: string }) {
  const { to, resetUrl } = params;
  await send({
    to,
    subject: "Reset your password",
    html: `
      <p>Someone asked to reset the password for your artist account. If it was you, pick a new one here:</p>
      <p>${button(resetUrl, "Choose a new password")}</p>
      <p style="color:#666;font-size:13px;">The link works once and expires in an hour. If you didn't ask for this, you can ignore this email and your password stays the same.</p>
    `,
  });
}

function clientDisplayName(client: { name?: string | null; email: string }): string {
  return client.name?.trim() || client.email;
}

export async function sendNewRequestToArtist(params: {
  to: string;
  client: { name?: string | null; email: string };
  status: "YELLOW_ARTIST_REVIEW" | "RED_CONSULTATION_REQUIRED";
  priceLow?: number | null;
  priceHigh?: number | null;
  placement?: string | null;
  requestUrl: string;
  /** The automatic estimate couldn't be made, so the artist sets the price. */
  estimateFailed?: boolean;
}) {
  const { to, client, status, priceLow, priceHigh, placement, requestUrl, estimateFailed } = params;
  const who = clientDisplayName(client);
  const needsReview = status === "YELLOW_ARTIST_REVIEW";
  const hasRange = priceLow != null && priceHigh != null;
  const noEstimateNote = estimateFailed
    ? "<p>The automatic estimate couldn't be made for this one, so it has no price yet. Please set the price yourself.</p>"
    : "";

  await send({
    to,
    subject: needsReview
      ? `New tattoo request from ${who} needs your review`
      : `New tattoo request from ${who} needs a consultation`,
    html: `
      <p>${escapeHtml(who)} sent you a tattoo request${placement ? ` (${escapeHtml(placement)})` : ""}.</p>
      ${hasRange ? `<p>Estimate: <strong>$${priceLow!.toFixed(0)}&ndash;$${priceHigh!.toFixed(0)}</strong></p>` : ""}
      ${noEstimateNote}
      <p>${
        needsReview
          ? "It's waiting on you: approve the price, change it, or decline. The client can't book until you do."
          : "It was sent to a consultation, and the client can book one now. You can also change the decision."
      }</p>
      <p>${button(requestUrl, needsReview ? "Review the request" : "Open the request")}</p>
    `,
  });
}

export async function sendNewBookingToArtist(params: {
  to: string;
  client: { name?: string | null; email: string };
  title: string;
  startTime: Date;
  timeZone: string;
  depositAmount?: number | null;
  detailsUrl: string;
}) {
  const { to, client, title, startTime, timeZone, depositAmount, detailsUrl } = params;
  const when = fmtDateTime(startTime, timeZone);
  await send({
    to,
    subject: `New booking: ${title} on ${when}`,
    html: `
      <p>${escapeHtml(clientDisplayName(client))} booked with you: ${escapeHtml(title)}.</p>
      <p><strong>${when}</strong></p>
      ${
        depositAmount != null && depositAmount > 0
          ? `<p>Deposit: $${depositAmount.toFixed(0)}. Mark it received from the booking page once it arrives.</p>`
          : ""
      }
      <p>${button(detailsUrl, "Open the booking")}</p>
    `,
  });
}
