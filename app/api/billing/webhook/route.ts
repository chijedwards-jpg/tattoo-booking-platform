import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getStripe, hasActiveSubscriptionAccess } from "@/lib/stripe";
import { subscriptionChangeFor } from "@/lib/billingWebhook";

export const dynamic = "force-dynamic";

/**
 * Stripe → us. Keeps each artist's stored subscription status in step with
 * Stripe after checkout: trial ending, renewals, failed payments and
 * cancellations. Without it, /api/billing/confirm was the only writer, so an
 * artist who stopped paying kept their dashboard forever.
 *
 * Setup: Stripe Dashboard → Developers → Webhooks → Add endpoint
 *   URL:    {APP_URL}/api/billing/webhook
 *   Events: checkout.session.completed, customer.subscription.created,
 *           customer.subscription.updated, customer.subscription.deleted
 * then put its signing secret (whsec_...) in STRIPE_WEBHOOK_SECRET.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("STRIPE_WEBHOOK_SECRET is not set — rejecting Stripe webhook");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  // Signature is computed over the exact bytes Stripe sent, so read the raw
  // text — never a parsed-and-reserialized body.
  const payload = await req.text();

  let event;
  try {
    event = getStripe().webhooks.constructEvent(payload, signature, secret);
  } catch (err) {
    console.error("Stripe webhook signature check failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const change = subscriptionChangeFor(event as unknown as Parameters<typeof subscriptionChangeFor>[0]);
  if (!change) return NextResponse.json({ received: true, ignored: event.type });

  if (change.match.by === "artistId") {
    const updated = await prisma.artist.updateMany({
      where: { id: change.match.artistId },
      data: change.data,
    });
    return NextResponse.json({ received: true, updated: updated.count });
  }

  const artist = await prisma.artist.findUnique({
    where: { stripeCustomerId: change.match.customerId },
    select: { id: true, stripeSubscriptionId: true },
  });
  if (!artist) {
    // A customer we never linked (or one from another app on the same Stripe
    // account). Answer 200 so Stripe doesn't keep retrying it.
    return NextResponse.json({ received: true, updated: 0 });
  }

  // An artist who cancelled and later resubscribed has two subscriptions.
  // Late news about the old one must not lock them out of the new one.
  const incomingId = change.data.stripeSubscriptionId;
  const isOtherSubscription = artist.stripeSubscriptionId && incomingId && artist.stripeSubscriptionId !== incomingId;
  if (isOtherSubscription && !hasActiveSubscriptionAccess(change.data.stripeSubscriptionStatus)) {
    return NextResponse.json({ received: true, updated: 0, staleSubscription: true });
  }

  await prisma.artist.update({ where: { id: artist.id }, data: change.data });
  return NextResponse.json({ received: true, updated: 1 });
}
