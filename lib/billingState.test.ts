import { hasLiveSubscription, paywallKind, trialAllowed } from "./billingState";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const a = (status: string | null, customer: string | null = "cus_1", sub: string | null = "sub_1") => ({
  stripeCustomerId: customer,
  stripeSubscriptionId: sub,
  stripeSubscriptionStatus: status,
});

assert(paywallKind(a("past_due")) === "fix_payment", "declined card goes to fix payment, not a new trial");
assert(paywallKind(a("unpaid")) === "fix_payment", "unpaid goes to fix payment");
assert(paywallKind(a("incomplete")) === "fix_payment", "unfinished first payment goes to fix payment");
assert(paywallKind(a("canceled")) === "resubscribe", "canceled plan offers resubscribe");
assert(paywallKind(a(null, null, null)) === "start_trial", "brand-new artist gets the free trial");
assert(paywallKind(a("past_due", null, null)) === "start_trial", "no Stripe customer on file can't open a payment fix");

assert(trialAllowed({ stripeSubscriptionId: null }, 0), "first plan gets the trial");
assert(!trialAllowed({ stripeSubscriptionId: "sub_1" }, 0), "resubscribing gets no second trial");
assert(!trialAllowed({ stripeSubscriptionId: null }, 1), "a past plan in Stripe means no second trial");

assert(hasLiveSubscription(["past_due"]), "a past-due plan still counts as live");
assert(hasLiveSubscription(["canceled", "trialing"]), "any live plan counts");
assert(!hasLiveSubscription(["canceled", "incomplete_expired"]), "ended plans don't block a new checkout");
assert(!hasLiveSubscription([]), "no plans at all doesn't block");
