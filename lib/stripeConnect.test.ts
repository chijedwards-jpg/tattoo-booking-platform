import { cardDepositsOn, platformFeeCents } from "./stripeConnect";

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
