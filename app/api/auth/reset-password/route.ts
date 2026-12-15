import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSecret, hashPassword, createSession } from "@/lib/auth";
import { readResetToken, verifyResetToken } from "@/lib/passwordReset";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

const Schema = z.object({
  token: z.string().min(1).max(500),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

const BAD_LINK = "This reset link has expired or was already used. Please ask for a new one.";

export async function POST(req: NextRequest) {
  if (!checkRateLimit(`reset-password:${getClientIp(req)}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit." }, { status: 429 });
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }

  const read = readResetToken(parsed.data.token);
  if (!read) return NextResponse.json({ error: BAD_LINK }, { status: 400 });

  const artist = await prisma.artist.findUnique({
    where: { id: read.artistId },
    select: { id: true, passwordHash: true },
  });
  if (!artist || !verifyResetToken(getSecret(), parsed.data.token, artist)) {
    return NextResponse.json({ error: BAD_LINK }, { status: 400 });
  }

  // Only update if the hash is still the one the token was signed against,
  // so the same link used twice at once can't set two passwords.
  const updated = await prisma.artist.updateMany({
    where: { id: artist.id, passwordHash: artist.passwordHash },
    data: { passwordHash: await hashPassword(parsed.data.password) },
  });
  if (updated.count === 0) return NextResponse.json({ error: BAD_LINK }, { status: 400 });

  await createSession(artist.id);
  return NextResponse.json({ ok: true });
}
