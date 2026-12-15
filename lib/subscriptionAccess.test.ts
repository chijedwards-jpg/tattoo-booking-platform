import { acceptsClientBookings } from "./subscriptionAccess";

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
