/**
 * What the paywall should offer an artist who can't get into the dashboard,
 * and whether a new checkout is allowed to start. Plain data in, plain data
 * out, so it can be tested without Stripe.
 */

/**
 * Stripe statuses where a subscription still exists but a payment is owed or
 * waiting: the card was declined (past_due, unpaid), the first payment needs
 * the artist to finish it (incomplete), or the plan is paused. Starting a new
 * checkout here would make a second subscription and bill twice, so the
 * artist is sent to fix the payment on the plan they already have.
 */
export const NEEDS_PAYMENT_FIX = new Set(["past_due", "unpaid", "incomplete", "paused"]);

/** Stripe statuses where the subscription is over and a new one may start. */
export const ENDED_STATUSES = new Set(["canceled", "incomplete_expired"]);

export type PaywallKind = "fix_payment" | "resubscribe" | "start_trial";

export function paywallKind(artist: {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeSubscriptionStatus: string | null;
}): PaywallKind {
  const status = artist.stripeSubscriptionStatus;
  if (status && NEEDS_PAYMENT_FIX.has(status) && artist.stripeCustomerId) return "fix_payment";
  if (artist.stripeSubscriptionId || status === "canceled") return "resubscribe";
  return "start_trial";
}

/** The free trial is for an artist's first plan only, not each time they resubscribe. */
export function trialAllowed(artist: { stripeSubscriptionId: string | null }, priorSubscriptionCount: number): boolean {
  return !artist.stripeSubscriptionId && priorSubscriptionCount === 0;
}

/** True when any of the customer's Stripe subscriptions is still live (not ended). */
export function hasLiveSubscription(statuses: string[]): boolean {
  return statuses.some((s) => !ENDED_STATUSES.has(s));
}
