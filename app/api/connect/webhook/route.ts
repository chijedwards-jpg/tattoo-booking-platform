import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getStripe } from "@/lib/stripe";
import { markDepositPaidFromSession, refreshConnectStatus } from "@/lib/stripeConnect";

export const dynamic = "force-dynamic";

/**
 * Stripe → us, for events on artists' own Stripe accounts. Marks card
 * deposits paid even if the client closes the page before coming back, and
 * keeps each artist's "can take card payments" flag current.
 *
 * Setup: Stripe Dashboard → Developers → Webhooks → Add endpoint, choose
 * "Events on connected accounts"
 *   URL:    {APP_URL}/api/connect/webhook
 *   Events: checkout.session.completed, checkout.session.async_payment_succeeded,
 *           account.updated
 * then put its signing secret in STRIPE_CONNECT_WEBHOOK_SECRET.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  if (!secret) {
    console.error("STRIPE_CONNECT_WEBHOOK_SECRET is not set — rejecting Connect webhook");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  const payload = await req.text();
  let event;
  try {
    event = getStripe().webhooks.constructEvent(payload, signature, secret);
  } catch (err) {
    console.error("Connect webhook signature check failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const accountId = event.account;
  if (!accountId) return NextResponse.json({ received: true });

  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      await markDepositPaidFromSession(event.data.object, accountId);
    } else if (event.type === "account.updated") {
      const artist = await prisma.artist.findUnique({ where: { stripeConnectAccountId: accountId }, select: { id: true } });
      if (artist) await refreshConnectStatus(artist.id, accountId);
    }
  } catch (err) {
    console.error("Connect webhook handling failed:", err);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
