import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { refreshConnectStatus } from "@/lib/stripeConnect";
import { appUrl } from "@/lib/reminders";

export const dynamic = "force-dynamic";

/** Where Stripe sends the artist after sign-up. Saves whether card payments are on yet. */
export async function GET() {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.redirect(`${appUrl()}/login`);
  const artist = await prisma.artist.findUnique({ where: { id: artistId }, select: { stripeConnectAccountId: true } });
  if (artist?.stripeConnectAccountId) {
    try {
      await refreshConnectStatus(artistId, artist.stripeConnectAccountId);
    } catch (err) {
      console.error("Stripe Connect status check failed:", err);
    }
  }
  return NextResponse.redirect(`${appUrl()}/dashboard/settings/payments?connect=done`);
}
