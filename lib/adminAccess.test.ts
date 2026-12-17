import { isAdminEmail, missingSetup, planKind } from "./adminAccess";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

assert(isAdminEmail("me@shop.com", "me@shop.com"), "a listed email is an admin");
assert(isAdminEmail(" Me@Shop.com", "a@b.com, ME@shop.com "), "capitals and spaces don't matter");
assert(!isAdminEmail("you@shop.com", "me@shop.com"), "an unlisted email is not");
assert(!isAdminEmail("me@shop.co", "me@shop.com"), "a partial match is not");
assert(!isAdminEmail("", ""), "an empty list has no admins");
assert(!isAdminEmail("", "me@shop.com,"), "a stray comma doesn't let a blank email in");
delete process.env.ADMIN_EMAILS;
assert(!isAdminEmail("me@shop.com"), "nobody is an admin when the setting is missing");

const artist = (status: string | null, owner?: string | null, id: string | null = status ? "sub_1" : null) => ({
  stripeSubscriptionId: id,
  stripeSubscriptionStatus: status,
  studio: owner === undefined ? null : { owner: { stripeSubscriptionStatus: owner } },
});
assert(planKind(artist("trialing")) === "trial", "trialing is a trial");
assert(planKind(artist("active")) === "paying", "active is paying");
assert(planKind(artist("past_due")) === "payment_problem", "past due is a payment problem");
assert(planKind(artist("canceled")) === "ended", "canceled has ended");
assert(planKind(artist(null)) === "none", "no subscription is no plan");
assert(planKind(artist(null, "active")) === "studio", "a studio member is covered by the owner");
assert(planKind(artist("canceled", "trialing")) === "studio", "studio cover beats their own ended plan");
assert(planKind(artist("trialing", "active")) === "trial", "their own live plan is what shows");
assert(planKind(artist(null, "canceled")) === "none", "an ended studio plan covers nobody");

assert(missingSetup("none", false).length === 2, "a brand-new account needs a plan and hours");
assert(missingSetup("trial", true).length === 0, "a plan and hours means ready");
assert(missingSetup("ended", true).length === 0, "a lapsed plan isn't unfinished setup");
console.log("All admin access tests passed");
