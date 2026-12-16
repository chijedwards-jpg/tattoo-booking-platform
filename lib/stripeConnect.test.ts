import { cardDepositsOn, platformFeeCents, sessionPaysDeposit } from "./stripeConnect";

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
  console.log("ok:", msg);
}

assert(platformFeeCents(10000, undefined) === 0, "no fee by default");
assert(platformFeeCents(10000, "0") === 0, "zero fee");
assert(platformFeeCents(10000, "2.5") === 250, "2.5% of $100 is $2.50");
assert(platformFeeCents(10000, "90") === 2000, "fee capped at 20%");
assert(platformFeeCents(10000, "abc") === 0, "bad setting means no fee");
assert(platformFeeCents(10000, "-5") === 0, "negative setting means no fee");

const ready = { cardDepositsEnabled: true, stripeConnectChargesEnabled: true, stripeConnectAccountId: "acct_1" };
assert(cardDepositsOn(ready), "on when switched on and Stripe is ready");
assert(!cardDepositsOn({ ...ready, cardDepositsEnabled: false }), "off when the artist turned it off");
assert(!cardDepositsOn({ ...ready, stripeConnectChargesEnabled: false }), "off when Stripe isn't ready");
assert(!cardDepositsOn({ ...ready, stripeConnectAccountId: null }), "off without an account");

console.log("all stripe connect checks passed");

{
  const appt = { id: "appt_1", depositAmount: 50 };
  const paid = { payment_status: "paid", metadata: { appointmentId: "appt_1" }, client_reference_id: "appt_1", amount_total: 5000 };
  assert(sessionPaysDeposit(paid, appt), "a paid page for this appointment counts, even if it isn't the latest one");
  assert(!sessionPaysDeposit({ ...paid, payment_status: "unpaid" }, appt), "an unpaid page doesn't count");
  assert(!sessionPaysDeposit({ ...paid, metadata: { appointmentId: "appt_2" } }, appt), "another appointment's page doesn't count");
  assert(!sessionPaysDeposit({ ...paid, amount_total: 100 }, appt), "a page for less than the deposit doesn't count");
  assert(!sessionPaysDeposit(paid, { id: "appt_1", depositAmount: null }), "no deposit due, nothing to mark");
}
