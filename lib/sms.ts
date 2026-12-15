/**
 * Text messages through Twilio's REST API (no SDK needed).
 *
 * Like email, texting is optional: until TWILIO_ACCOUNT_SID,
 * TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER are all set, sendSms() skips
 * quietly, so the site works the same with or without a Twilio account.
 */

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
