import type Stripe from "stripe";
import { prisma } from "./db";
import { getStripe } from "./stripe";
import { appUrl } from "./reminders";

/**
 * Card deposits go straight to the artist's own Stripe account (Stripe
 * Connect, "direct charges"). The artist is the seller: Stripe's card fee and
 * any refund or chargeback come out of the artist's Stripe balance, and Stripe
 * (not this platform) covers an account that goes negative. The artist gets
 * the full Stripe dashboard for refunds and payouts.
 */

// Labels card-deposit checkouts in the Stripe dashboard.
const INTEGRATION_ID = "deposit_checkout_qmkdrtzp";

/** Whether the artist's booking pages should offer to pay the deposit by card. */
export function cardDepositsOn(artist: {
  cardDepositsEnabled: boolean;
  stripeConnectChargesEnabled: boolean;
  stripeConnectAccountId: string | null;
}): boolean {
  return artist.cardDepositsEnabled && artist.stripeConnectChargesEnabled && !!artist.stripeConnectAccountId;
}

/** Optional cut the platform keeps from each deposit, from PLATFORM_DEPOSIT_FEE_PERCENT. Defaults to 0. */
export function platformFeeCents(amountCents: number, percentSetting = process.env.PLATFORM_DEPOSIT_FEE_PERCENT): number {
  const pct = Number(percentSetting ?? 0);
  if (!Number.isFinite(pct) || pct <= 0) return 0;
  const capped = Math.min(pct, 20);
  return Math.floor((amountCents * capped) / 100);
}

/** Makes the artist's connected Stripe account, or returns the one they have. */
export async function ensureConnectAccount(artist: {
  id: string;
  name: string;
  email: string;
  stripeConnectAccountId: string | null;
}): Promise<string> {
  if (artist.stripeConnectAccountId) return artist.stripeConnectAccountId;

  const account = await getStripe().v2.core.accounts.create({
    display_name: artist.name,
    contact_email: artist.email,
    dashboard: "full",
    identity: { country: "us" },
    defaults: {
      currency: "usd",
      responsibilities: { fees_collector: "stripe", losses_collector: "stripe" },
    },
    configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
    metadata: { artistId: artist.id },
  });

  // Only claim the slot if nobody else did in the meantime (double click).
  const claimed = await prisma.artist.updateMany({
    where: { id: artist.id, stripeConnectAccountId: null },
    data: { stripeConnectAccountId: account.id },
  });
  if (claimed.count === 0) {
    const current = await prisma.artist.findUnique({ where: { id: artist.id }, select: { stripeConnectAccountId: true } });
    return current?.stripeConnectAccountId ?? account.id;
  }
  return account.id;
}

/** A one-time Stripe page where the artist enters their business and bank details. */
export async function connectOnboardingUrl(accountId: string): Promise<string> {
  const link = await getStripe().v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        refresh_url: `${appUrl()}/api/connect/onboard`,
        return_url: `${appUrl()}/api/connect/return`,
      },
    },
  });
  return link.url;
}

/** Reads from Stripe whether the account can take card payments yet, and saves it. */
export async function refreshConnectStatus(artistId: string, accountId: string): Promise<boolean> {
  const account = await getStripe().v2.core.accounts.retrieve(accountId, { include: ["configuration.merchant"] });
  const active = account.configuration?.merchant?.capabilities?.card_payments?.status === "active";
  await prisma.artist.update({ where: { id: artistId }, data: { stripeConnectChargesEnabled: active } });
  return active;
}

/** Starts a Stripe Checkout page on the artist's account for one appointment's deposit. */
export async function createDepositCheckout(params: {
  accountId: string;
  appointmentId: string;
  clientToken: string;
  amountDollars: number;
  artistName: string;
  whenText: string;
  clientEmail: string;
}): Promise<{ id: string; url: string }> {
  const amountCents = Math.round(params.amountDollars * 100);
  const fee = platformFeeCents(amountCents);
  const back = `${appUrl()}/c/${params.clientToken}`;

  const session = await getStripe().checkout.sessions.create(
    {
      mode: "payment",
      integration_identifier: INTEGRATION_ID,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: amountCents,
            product_data: {
              name: `Tattoo deposit with ${params.artistName}`,
              description: params.whenText,
            },
          },
        },
      ],
      customer_email: params.clientEmail,
      client_reference_id: params.appointmentId,
      metadata: { appointmentId: params.appointmentId },
      payment_intent_data: {
        metadata: { appointmentId: params.appointmentId },
        ...(fee > 0 ? { application_fee_amount: fee } : {}),
      },
      // An unpaid page closes on its own after 30 minutes (Stripe's shortest).
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      success_url: `${back}?deposit_session={CHECKOUT_SESSION_ID}`,
      cancel_url: back,
    },
    { stripeAccount: params.accountId }
  );
  if (!session.url) throw new Error("Stripe did not return a checkout URL");
  return { id: session.id, url: session.url };
}

/**
 * Whether a finished Checkout session pays this appointment's deposit. Pure,
 * so it can be tested. Any paid session started for this appointment counts,
 * not only the latest one: a client may open the payment page twice and pay
 * in the first tab.
 */
export function sessionPaysDeposit(
  session: { payment_status: string | null; metadata?: Record<string, string> | null; client_reference_id?: string | null; amount_total?: number | null },
  appt: { id: string; depositAmount: number | null }
): boolean {
  if (session.payment_status !== "paid") return false;
  if (session.metadata?.appointmentId !== appt.id) return false;
  if (session.client_reference_id && session.client_reference_id !== appt.id) return false;
  if (!appt.depositAmount || session.amount_total == null) return false;
  return session.amount_total >= Math.round(appt.depositAmount * 100);
}

/**
 * Marks a deposit paid from a finished Checkout session. Safe to call more
 * than once (return page and webhook both do). Only trusts a session that
 * was paid, belongs to the account that owns the appointment, and was
 * started for this appointment at its deposit amount.
 */
export async function markDepositPaidFromSession(
  session: Stripe.Checkout.Session,
  accountId: string,
  expectedAppointmentId?: string
): Promise<boolean> {
  const appointmentId = session.metadata?.appointmentId;
  if (!appointmentId) return false;
  if (expectedAppointmentId && appointmentId !== expectedAppointmentId) return false;

  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, depositAmount: true, artist: { select: { stripeConnectAccountId: true } } },
  });
  if (!appt || appt.artist.stripeConnectAccountId !== accountId) return false;
  if (!sessionPaysDeposit(session, appt)) return false;

  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
  await prisma.appointment.updateMany({
    where: { id: appointmentId, depositPaidAt: null },
    data: {
      depositPaid: true,
      depositPaidAt: new Date(),
      depositPaymentIntentId: paymentIntentId,
      depositCheckoutSessionId: session.id,
    },
  });
  return true;
}

/**
 * Before starting a new deposit payment page: if the one already started
 * for this appointment was paid, mark it and say so; if it's still open,
 * close it so the client can't pay twice in two tabs.
 */
export async function settleEarlierDepositSession(
  sessionId: string,
  accountId: string,
  appointmentId: string
): Promise<"paid" | "closed"> {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId, {}, { stripeAccount: accountId });
  if (await markDepositPaidFromSession(session, accountId, appointmentId)) return "paid";
  if (session.status === "open") {
    try {
      await stripe.checkout.sessions.expire(sessionId, {}, { stripeAccount: accountId });
    } catch (err) {
      // It may have just finished; the webhook will settle it either way.
      console.error("Couldn't close the earlier deposit page:", err);
    }
  }
  return "closed";
}

/** Reads a Checkout session from the artist's account and marks the deposit paid if it was. */
export async function confirmDepositSession(sessionId: string, accountId: string, appointmentId: string): Promise<boolean> {
  const session = await getStripe().checkout.sessions.retrieve(sessionId, {}, { stripeAccount: accountId });
  return markDepositPaidFromSession(session, accountId, appointmentId);
}
