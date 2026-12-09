import { subscriptionChangeFor } from "./billingWebhook";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const ev = (type: string, object: Record<string, unknown>) => ({ type, data: { object } });

// checkout.session.completed
const checkout = subscriptionChangeFor(
  ev("checkout.session.completed", {
    mode: "subscription",
    client_reference_id: "artist_1",
    customer: "cus_1",
    subscription: "sub_1",
  })
);
assert(checkout?.match.by === "artistId", "checkout matches the artist it was started for");
assert(checkout?.data.stripeCustomerId === "cus_1", "checkout links the Stripe customer");
assert(checkout?.data.stripeSubscriptionId === "sub_1", "checkout links the subscription");
assert(checkout?.data.stripeSubscriptionStatus === "trialing", "checkout unlocks the trial");

assert(
  subscriptionChangeFor(ev("checkout.session.completed", { mode: "payment", client_reference_id: "a", customer: "c", subscription: null })) === null,
  "one-off payment checkouts are ignored"
);
assert(
  subscriptionChangeFor(ev("checkout.session.completed", { mode: "subscription", customer: "c", subscription: "s" })) === null,
  "checkout without an artist id is ignored"
);
assert(
  subscriptionChangeFor(
    ev("checkout.session.completed", { mode: "subscription", client_reference_id: "a", customer: { id: "cus_x" }, subscription: { id: "sub_x" } })
  )?.data.stripeCustomerId === "cus_x",
  "expanded customer objects are read by id"
);

// subscription lifecycle
const pastDue = subscriptionChangeFor(ev("customer.subscription.updated", { id: "sub_1", customer: "cus_1", status: "past_due" }));
assert(pastDue?.match.by === "customer", "subscription events match by customer");
assert(pastDue?.data.stripeSubscriptionStatus === "past_due", "failed payment is recorded");

const active = subscriptionChangeFor(ev("customer.subscription.updated", { id: "sub_1", customer: "cus_1", status: "active" }));
assert(active?.data.stripeSubscriptionStatus === "active", "trial converting to paid is recorded");

const deleted = subscriptionChangeFor(ev("customer.subscription.deleted", { id: "sub_1", customer: "cus_1", status: "active" }));
assert(deleted?.data.stripeSubscriptionStatus === "canceled", "deleted subscription is always canceled");

assert(subscriptionChangeFor(ev("invoice.paid", { id: "in_1" })) === null, "untracked events are ignored");
assert(subscriptionChangeFor(ev("customer.subscription.updated", { id: "sub_1", status: "active" })) === null, "subscription without customer is ignored");

console.log("\nAll billing webhook tests passed.");
