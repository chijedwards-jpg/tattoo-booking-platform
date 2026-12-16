import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { createSubscriptionCheckoutSession, customerSubscriptionStatuses } from "@/lib/stripe";
import { hasLiveSubscription, trialAllowed } from "@/lib/billingState";

export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { email: true, stripeCustomerId: true, stripeSubscriptionId: true },
  });
  if (!artist) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  // Monthly unless the yearly plan is asked for (and set up).
  const body = await req.json().catch(() => null);
  const interval = body && body.interval === "year" ? "year" : "month";

  // An artist who already has a plan in Stripe (even one with a declined
  // card) must never get a second one: that would bill them twice. Checked
  // against Stripe itself, since our stored status can lag a webhook.
  let priorSubscriptions = 0;
  if (artist.stripeCustomerId) {
    let statuses: string[];
    try {
      statuses = await customerSubscriptionStatuses(artist.stripeCustomerId);
    } catch (err) {
      console.error("Couldn't check existing subscriptions before checkout:", err);
      return NextResponse.json({ error: "Couldn't reach billing. Please try again." }, { status: 503 });
    }
    if (hasLiveSubscription(statuses)) {
      return NextResponse.json(
        { error: "You already have a plan. Update your card instead of starting a new one.", fixPayment: true },
        { status: 409 }
      );
    }
    priorSubscriptions = statuses.length;
  }

  const url = await createSubscriptionCheckoutSession({
    artistId,
    email: artist.email,
    stripeCustomerId: artist.stripeCustomerId,
    interval,
    withTrial: trialAllowed(artist, priorSubscriptions),
  });

  return NextResponse.json({ url });
}
