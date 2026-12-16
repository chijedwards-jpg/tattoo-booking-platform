import { acceptsClientBookings, effectiveSubscriptionStatus } from "./subscriptionAccess";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const open = (status: string | null, slug = "some-artist") =>
  acceptsClientBookings({ slug, stripeSubscriptionStatus: status });

assert(open("trialing"), "trialing artist takes bookings");
assert(open("active"), "paying artist takes bookings");
assert(open("past_due"), "past-due artist keeps taking bookings while Stripe retries the card");
assert(!open(null), "artist who never started the trial is closed");
assert(!open("canceled"), "canceled artist is closed");
assert(!open("unpaid"), "unpaid artist is closed");
assert(!open("incomplete_expired"), "expired checkout is closed");
assert(open(null, "demo-artist"), "the demo page is always open");

// Studio plan: a member is covered by the studio owner's plan.
{
  const studio = (status: string | null) => ({ owner: { stripeSubscriptionStatus: status } });
  assert(effectiveSubscriptionStatus({ stripeSubscriptionStatus: null, studio: studio("active") }) === "active", "member with no plan uses the owner's active plan");
  assert(effectiveSubscriptionStatus({ stripeSubscriptionStatus: "active", studio: studio("canceled") }) === "active", "a member's own active plan isn't dragged down by the owner's");
  assert(effectiveSubscriptionStatus({ stripeSubscriptionStatus: "canceled", studio: studio("trialing") }) === "trialing", "owner's trial covers a member whose own plan was canceled");
  assert(effectiveSubscriptionStatus({ stripeSubscriptionStatus: "past_due", studio: null }) === "past_due", "no studio: own status");
  assert(acceptsClientBookings({ slug: "x", stripeSubscriptionStatus: null, studio: studio("active") }), "member's booking page opens on the owner's plan");
  assert(!acceptsClientBookings({ slug: "x", stripeSubscriptionStatus: null, studio: studio("canceled") }), "member's page closes when the owner's plan ends");
}
