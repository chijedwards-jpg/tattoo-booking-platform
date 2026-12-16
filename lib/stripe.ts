import Stripe from "stripe";

let _stripe: Stripe | null = null;

/** Lazily constructed — importing this file must not throw when the key isn't set yet. */
export function getStripe(): Stripe {
  if (!_stripe) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not set in .env");
    _stripe = new Stripe(key);
  }
  return _stripe;
}

/** Subscription statuses that should keep the dashboard unlocked. */
export function hasActiveSubscriptionAccess(status: string | null): boolean {
  return status === "trialing" || status === "active";
}

const TRIAL_PERIOD_DAYS = 14;

export type PlanInterval = "month" | "year";

/** The yearly plan shows up only once its Stripe price is set in STRIPE_YEARLY_PRICE_ID. */
export function yearlyPlanAvailable(): boolean {
  return !!process.env.STRIPE_YEARLY_PRICE_ID;
}

let yearlyLabelCache: { label: string | null; at: number } | null = null;

/**
 * The yearly price as Stripe has it, like "$290/yr", so changing the price in
 * Stripe changes what the site shows. Cached for 10 minutes; null when the
 * yearly plan isn't set up or Stripe can't be reached.
 */
export async function yearlyPlanLabel(): Promise<string | null> {
  const priceId = process.env.STRIPE_YEARLY_PRICE_ID;
  if (!priceId || !process.env.STRIPE_SECRET_KEY) return null;
  if (yearlyLabelCache && Date.now() - yearlyLabelCache.at < 10 * 60 * 1000) return yearlyLabelCache.label;
  let label: string | null = null;
  try {
    const price = await getStripe().prices.retrieve(priceId);
    if (price.unit_amount != null && price.recurring?.interval === "year") {
      const amount = price.unit_amount / 100;
      const text = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: price.currency.toUpperCase(),
        maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      }).format(amount);
      label = `${text}/yr`;
    }
  } catch {
    label = null;
  }
  yearlyLabelCache = { label, at: Date.now() };
  return label;
}

export async function createSubscriptionCheckoutSession(params: {
  artistId: string;
  email: string;
  stripeCustomerId: string | null;
  interval?: PlanInterval;
  /** False for an artist who has had a plan before: the trial is for the first plan only. */
  withTrial?: boolean;
}): Promise<string> {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const yearly = params.interval === "year" && yearlyPlanAvailable();
  const priceId = yearly ? process.env.STRIPE_YEARLY_PRICE_ID : process.env.STRIPE_PRICE_ID;
  if (!priceId) throw new Error("STRIPE_PRICE_ID is not set in .env");

  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    client_reference_id: params.artistId,
    // Reuse the existing Stripe customer on re-subscribe (e.g. after a
    // canceled plan) instead of creating a duplicate customer record.
    ...(params.stripeCustomerId
      ? { customer: params.stripeCustomerId }
      : { customer_email: params.email }),
    ...(params.withTrial === false ? {} : { subscription_data: { trial_period_days: TRIAL_PERIOD_DAYS } }),
    success_url: `${appUrl}/api/billing/confirm?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl}/dashboard`,
  });

  if (!session.url) throw new Error("Stripe did not return a checkout URL");
  return session.url;
}

/**
 * Statuses of every subscription this Stripe customer has, newest first.
 * Read from Stripe itself rather than our stored copy, which can lag behind
 * a webhook.
 */
export async function customerSubscriptionStatuses(stripeCustomerId: string): Promise<string[]> {
  const list = await getStripe().subscriptions.list({ customer: stripeCustomerId, status: "all", limit: 20 });
  return list.data.map((s) => s.status);
}

/**
 * Where an artist with a declined or unfinished payment should go to fix it:
 * the open bill's own payment page when there is one (paying it with a new
 * card brings the plan back), otherwise Stripe's billing portal to update
 * the card on file. Never a new checkout, which would bill them twice.
 */
export async function paymentFixUrl(stripeCustomerId: string, stripeSubscriptionId: string | null): Promise<string> {
  if (stripeSubscriptionId) {
    try {
      const sub = await getStripe().subscriptions.retrieve(stripeSubscriptionId, { expand: ["latest_invoice"] });
      const invoice = sub.latest_invoice;
      const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
      if (
        customerId === stripeCustomerId &&
        invoice &&
        typeof invoice !== "string" &&
        invoice.status === "open" &&
        invoice.hosted_invoice_url
      ) {
        return invoice.hosted_invoice_url;
      }
    } catch (err) {
      console.error("Couldn't look up the open bill; using the billing portal instead:", err);
    }
  }
  return createBillingPortalSession(stripeCustomerId);
}

export async function createBillingPortalSession(stripeCustomerId: string): Promise<string> {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const session = await getStripe().billingPortal.sessions.create({
    customer: stripeCustomerId,
    return_url: `${appUrl}/dashboard/settings/billing`,
  });
  return session.url;
}
