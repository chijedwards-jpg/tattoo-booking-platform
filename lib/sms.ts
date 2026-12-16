/**
 * Text messages through Twilio's REST API (no SDK needed).
 *
 * Like email, texting is optional: until TWILIO_ACCOUNT_SID,
 * TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER are all set, sendSms() skips
 * quietly, so the site works the same with or without a Twilio account.
 */

import { prisma } from "./db";
import { noteDeliveryProblem } from "./artistNotices";
import type { MessageLogContext } from "./email";

export function isSmsConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER
  );
}

/**
 * Turns what someone typed into a phone box into the +15551234567 form
 * Twilio needs, or null when it can't be a real number. Ten digits are read
 * as a US/Canada number; anything else must already start with + and a
 * country code.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  if (digits.length === 10 && /^[2-9]/.test(digits)) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1") && /^1[2-9]/.test(digits)) return `+${digits}`;
  return null;
}

export type SmsResult = { status: "SENT"; id: string } | { status: "SKIPPED"; reason: string };

/** Sends one text. Throws when Twilio refuses it, like the email sender. */
export async function sendSms({ to, body }: { to: string; body: string }): Promise<SmsResult> {
  if (!isSmsConfigured()) return { status: "SKIPPED", reason: "Texting isn't set up" };
  const phone = normalizePhone(to);
  if (!phone) return { status: "SKIPPED", reason: "Not a valid phone number" };

  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: phone, From: process.env.TWILIO_FROM_NUMBER!, Body: body }),
  });
  const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
  if (!res.ok || !data.sid) {
    throw new Error(`Twilio refused the text: ${data.message ?? res.status}`);
  }
  return { status: "SENT", id: data.sid };
}

// ---------------------------------------------------------------------------
// The texts the site sends
// ---------------------------------------------------------------------------

/** "Tue, Dec 16 at 2:00 PM MST" in the artist's time zone. */
export function formatTextTime(startTime: Date, timeZone: string): string {
  const day = startTime.toLocaleDateString("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" });
  const time = startTime.toLocaleTimeString("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  return `${day} at ${time}`;
}

const STOP_NOTE = "Reply STOP to stop texts.";

export function bookingConfirmationText(p: {
  artistName: string;
  title: string;
  startTime: Date;
  timeZone: string;
  link?: string;
}): string {
  return [
    `You're booked with ${p.artistName}: ${p.title}, ${formatTextTime(p.startTime, p.timeZone)}.`,
    p.link ? `Details: ${p.link}` : null,
    STOP_NOTE,
  ]
    .filter(Boolean)
    .join(" ");
}

export function reminderText(p: {
  artistName: string;
  title: string;
  startTime: Date;
  timeZone: string;
  link?: string;
}): string {
  return [
    `Reminder: your ${p.title.toLowerCase()} with ${p.artistName} is ${formatTextTime(p.startTime, p.timeZone)}.`,
    p.link ? `Details: ${p.link}` : null,
    STOP_NOTE,
  ]
    .filter(Boolean)
    .join(" ");
}

export function newRequestArtistText(p: {
  clientName: string;
  needsConsultation: boolean;
  link: string;
}): string {
  return `New tattoo request from ${p.clientName} ${p.needsConsultation ? "needs a consultation" : "needs your review"}: ${p.link}`;
}

export function newBookingArtistText(p: {
  clientName: string;
  title: string;
  startTime: Date;
  timeZone: string;
  link: string;
}): string {
  return `New booking: ${p.clientName}, ${p.title}, ${formatTextTime(p.startTime, p.timeZone)}. ${p.link}`;
}

/**
 * Texts a client, but only one who ticked the box agreeing to texts and gave
 * a usable number. Never throws: a failed text must not break a booking.
 * Sent and failed texts land in the client's message history.
 */
export async function textClient(p: {
  client: { phone: string | null; smsConsent: boolean };
  body: string;
  log: MessageLogContext;
}): Promise<void> {
  if (!p.client.smsConsent || !p.client.phone || !isSmsConfigured()) return;
  try {
    const result = await sendSms({ to: p.client.phone, body: p.body });
    if (result.status === "SENT") await logText(p.log, p.client.phone, p.body, "SENT");
  } catch (err) {
    console.error("Failed to text client:", err);
    await logText(p.log, p.client.phone, p.body, "FAILED", err instanceof Error ? err.message : String(err));
  }
}

/**
 * Texts an artist who added a phone number in settings. Never throws. A text
 * that fails leaves a note on their dashboard (when onFail says what it was
 * about), since otherwise nobody would ever know.
 */
export async function textArtist(
  phone: string | null | undefined,
  body: string,
  onFail?: { artistId: string; about: string; link?: string }
): Promise<void> {
  if (!phone || !isSmsConfigured()) return;
  try {
    await sendSms({ to: phone, body });
  } catch (err) {
    console.error("Failed to text artist:", err);
    if (onFail) {
      await noteDeliveryProblem(onFail.artistId, `We couldn't text you about ${onFail.about}.`, onFail.link);
    }
  }
}

async function logText(
  log: MessageLogContext,
  to: string,
  body: string,
  status: "SENT" | "FAILED",
  error?: string
) {
  try {
    await prisma.messageLog.create({
      data: {
        artistId: log.artistId,
        clientId: log.clientId,
        appointmentId: log.appointmentId ?? null,
        kind: log.kind,
        channel: "SMS",
        to,
        subject: body.slice(0, 300),
        status,
        error: error?.slice(0, 500) ?? null,
      },
    });
  } catch (err) {
    console.error("Failed to record text history:", err);
  }
}

/**
 * What to save on the client for the "text me" box. Leaves consent alone
 * when the form didn't send the box at all (an older page still open in
 * someone's browser), and only counts a yes that came with a usable number.
 */
export function smsConsentUpdate(
  phone: string | undefined,
  textConsent: boolean | undefined,
  now = new Date()
): { smsConsent?: boolean; smsConsentAt?: Date | null } {
  if (textConsent === undefined) return {};
  if (textConsent && normalizePhone(phone)) return { smsConsent: true, smsConsentAt: now };
  return { smsConsent: false, smsConsentAt: null };
}
