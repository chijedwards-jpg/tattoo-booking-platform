import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";

const Schema = z.object({ enabled: z.boolean() });

/** Turns "clients can pay the deposit by card" on or off. Needs a working Stripe account to turn on. */
export async function PATCH(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid setting" }, { status: 400 });

  if (parsed.data.enabled) {
    const artist = await prisma.artist.findUnique({
      where: { id: artistId },
      select: { stripeConnectAccountId: true, stripeConnectChargesEnabled: true },
    });
    if (!artist?.stripeConnectAccountId || !artist.stripeConnectChargesEnabled) {
      return NextResponse.json({ error: "Finish connecting your Stripe account first." }, { status: 400 });
    }
  }

  await prisma.artist.update({ where: { id: artistId }, data: { cardDepositsEnabled: parsed.data.enabled } });
  return NextResponse.json({ ok: true });
}
