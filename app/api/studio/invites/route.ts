import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { INVITE_DAYS, newInviteToken } from "@/lib/studio";
import { appUrl } from "@/lib/reminders";

const Schema = z.object({
  email: z.string().trim().email().max(200).optional().or(z.literal("").transform(() => undefined)),
});

/** A one-time join link for an artist (owner only). */
export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const parsed = Schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email, or leave it blank" }, { status: 400 });

  const studio = await prisma.studio.findUnique({ where: { ownerId: artistId }, select: { id: true } });
  if (!studio) return NextResponse.json({ error: "Only the studio owner can invite artists." }, { status: 403 });

  const open = await prisma.studioInvite.count({ where: { studioId: studio.id, usedAt: null, expiresAt: { gt: new Date() } } });
  if (open >= 20) return NextResponse.json({ error: "Cancel some open invites first." }, { status: 429 });

  const invite = await prisma.studioInvite.create({
    data: {
      studioId: studio.id,
      token: newInviteToken(),
      email: parsed.data.email ?? null,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
    },
  });
  return NextResponse.json({ id: invite.id, url: `${appUrl()}/studio/join/${invite.token}`, expiresAt: invite.expiresAt });
}
