import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSecret } from "@/lib/auth";
import { createResetToken } from "@/lib/passwordReset";
import { sendPasswordResetEmail } from "@/lib/email";
import { appUrl } from "@/lib/reminders";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

const Schema = z.object({ email: z.string().trim().email().max(200) });

// Each request can send an email, so keep a script from using this to spam
// an inbox.
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60 * 60 * 1000;

/**
 * Emails a reset link if an artist has this address. Always answers the same
 * way, so the form can't be used to find out which emails have accounts.
 */
export async function POST(req: NextRequest) {
  if (!checkRateLimit(`forgot-password:${getClientIp(req)}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit." }, { status: 429 });
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid email" }, { status: 400 });
  }

  const artist = await prisma.artist.findFirst({
    where: { email: { equals: parsed.data.email, mode: "insensitive" } },
    select: { id: true, email: true, passwordHash: true },
  });

  if (artist) {
    const token = createResetToken(getSecret(), artist);
    try {
      await sendPasswordResetEmail({
        to: artist.email,
        resetUrl: `${appUrl()}/reset-password?token=${encodeURIComponent(token)}`,
      });
    } catch (err) {
      console.error("Failed to send password reset email:", err);
    }
  }

  return NextResponse.json({ ok: true });
}
