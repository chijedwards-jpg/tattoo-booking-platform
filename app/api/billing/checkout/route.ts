import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { createSubscriptionCheckoutSession } from "@/lib/stripe";

export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { email: true, stripeCustomerId: true },
  });
  if (!artist) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  // Monthly unless the yearly plan is asked for (and set up).
  const body = await req.json().catch(() => null);
  const interval = body && body.interval === "year" ? "year" : "month";

  const url = await createSubscriptionCheckoutSession({
    artistId,
    email: artist.email,
    stripeCustomerId: artist.stripeCustomerId,
    interval,
  });

  return NextResponse.json({ url });
}
