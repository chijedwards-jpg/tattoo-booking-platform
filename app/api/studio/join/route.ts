import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { inviteState, syncStudioSeats } from "@/lib/studio";
import { checkRateLimit } from "@/lib/rateLimit";

const Schema = z.object({ token: z.string().min(20).max(64) });

const MESSAGES = {
  missing: "That invite link doesn't work. Ask the studio owner for a new one.",
  used: "That invite link has already been used. Ask the studio owner for a new one.",
  expired: "That invite link has expired. Ask the studio owner for a new one.",
};

/** Joins the studio on a one-time invite link. */
export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Log in first" }, { status: 401 });
  if (!checkRateLimit(`studio-join:${artistId}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please try again later." }, { status: 429 });
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: MESSAGES.missing }, { status: 400 });

  const result = await prisma.$transaction(async (tx) => {
    const invite = await tx.studioInvite.findUnique({ where: { token: parsed.data.token } });
    const state = inviteState(invite);
    if (state !== "ok") return { error: MESSAGES[state], status: 400 } as const;

    const artist = await tx.artist.findUnique({ where: { id: artistId }, select: { studioId: true } });
    if (artist?.studioId) return { error: "You're already in a studio. Leave it first to join another.", status: 409 } as const;

    // Claim the invite first, so two people can't both use one link.
    const claimed = await tx.studioInvite.updateMany({ where: { id: invite!.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count === 0) return { error: MESSAGES.used, status: 400 } as const;

    await tx.artist.update({ where: { id: artistId }, data: { studioId: invite!.studioId } });
    return { studioId: invite!.studioId } as const;
  });

  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  await syncStudioSeats(result.studioId);
  return NextResponse.json({ ok: true });
}
