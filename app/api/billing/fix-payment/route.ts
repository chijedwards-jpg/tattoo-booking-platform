import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { paymentFixUrl } from "@/lib/stripe";

// For an artist whose card was declined: sends them to pay the open bill or
// update their card on the plan they already have, never to a new checkout.
export async function POST() {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { stripeCustomerId: true, stripeSubscriptionId: true },
  });
  if (!artist?.stripeCustomerId) {
    return NextResponse.json({ error: "No billing account yet" }, { status: 400 });
  }

  try {
    const url = await paymentFixUrl(artist.stripeCustomerId, artist.stripeSubscriptionId);
    return NextResponse.json({ url });
  } catch (err) {
    console.error("Couldn't open the payment fix page:", err);
    return NextResponse.json({ error: "Couldn't reach billing. Please try again." }, { status: 503 });
  }
}
