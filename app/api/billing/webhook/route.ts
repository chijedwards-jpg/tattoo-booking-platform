import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { prisma } from "@/lib/db";
import { getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/**
 * Stripe webhook: keeps each artist's stripeSubscriptionStatus in step with
 * Stripe after checkout (trial ending, renewals, failed payments,
 * cancellations from the billing portal). Without it, the status saved at
 * /api/billing/confirm would never change again.
 *
 * Stripe signs every request with STRIPE_WEBHOOK_SECRET, so a forged call
 * can't unlock a dashboard. Events can arrive late or out of order, so
 * instead of trusting the status inside the event, each handler reads the
 * subscription's current state back from Stripe and saves that.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("STRIPE_WEBHOOK_SECRET is not set; refusing Stripe webhook");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  // The signature covers the exact bytes Stripe sent, so read the raw text,
  // never a parsed-and-reserialized body.
  const body = await req.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode !== "subscription") break;
        const artistId = session.client_reference_id;
        const subscriptionId = idOf(session.subscription);
        const customerId = idOf(session.customer);
        if (!artistId || !subscriptionId || !customerId) break;
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        // updateMany: a stale or foreign client_reference_id simply matches
        // nothing instead of throwing.
        await prisma.artist.updateMany({
          where: { id: artistId },
          data: {
            stripeCustomerId: customerId,
            stripeSubscriptionId: subscription.id,
            stripeSubscriptionStatus: subscription.status,
          },
        });
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed": {
        const subscription = await stripe.subscriptions.retrieve(event.data.object.id);
        await syncSubscription(subscription);
        break;
      }

      default:
        break;
    }
  } catch (err) {
    // A 500 makes Stripe retry later, which is what we want for a
    // database or network hiccup.
    console.error(`Stripe webhook ${event.type} (${event.id}) failed:`, err);
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

async function syncSubscription(subscription: Stripe.Subscription) {
  // Match on the subscription itself first, so an event about an artist's
  // old, canceled subscription can't overwrite the status of a newer one.
  const updated = await prisma.artist.updateMany({
    where: { stripeSubscriptionId: subscription.id },
    data: { stripeSubscriptionStatus: subscription.status },
  });
  if (updated.count > 0) return;

  // First time we hear of this subscription (e.g. this event beat the
  // checkout redirect): attach it to the artist who owns the customer, but
  // only if they have no subscription yet or their current one is over.
  const customerId = idOf(subscription.customer);
  if (!customerId) return;
  const artist = await prisma.artist.findUnique({
    where: { stripeCustomerId: customerId },
    select: { id: true, stripeSubscriptionId: true, stripeSubscriptionStatus: true },
  });
  if (!artist) return;
  const currentIsLive =
    artist.stripeSubscriptionId &&
    artist.stripeSubscriptionStatus !== "canceled" &&
    artist.stripeSubscriptionStatus !== "incomplete_expired";
  if (currentIsLive) return;

  await prisma.artist.update({
    where: { id: artist.id },
    data: {
      stripeSubscriptionId: subscription.id,
      stripeSubscriptionStatus: subscription.status,
    },
  });
}
