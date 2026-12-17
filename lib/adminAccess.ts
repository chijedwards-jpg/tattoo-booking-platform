/**
 * Who may open the platform owner's /admin page, and how each artist is
 * described there. Plain data in, plain data out, so it can be tested
 * without a database.
 */
import { NEEDS_PAYMENT_FIX } from "./billingState";
import { effectiveSubscriptionStatus } from "./subscriptionAccess";

/**
 * ADMIN_EMAILS is a comma-separated list. Nobody is an admin when it's unset.
 *
 * Signup doesn't prove an email belongs to whoever typed it, so only list an
 * email that already has an artist account: emails are unique, so no one else
 * can sign up with it afterwards.
 */
export function isAdminEmail(email: string, adminEmails: string | undefined = process.env.ADMIN_EMAILS): boolean {
  const wanted = email.trim().toLowerCase();
  if (!wanted) return false;
  return (adminEmails ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .includes(wanted);
}

export type PlanKind = "trial" | "paying" | "studio" | "payment_problem" | "ended" | "none";

export function planKind(artist: {
  stripeSubscriptionId: string | null;
  stripeSubscriptionStatus: string | null;
  studio?: { owner: { stripeSubscriptionStatus: string | null } } | null;
}): PlanKind {
  const own = artist.stripeSubscriptionStatus;
  if (own === "active") return "paying";
  if (own === "trialing") return "trial";
  // Covered by the studio owner's plan, so they don't pay themselves.
  const effective = effectiveSubscriptionStatus(artist);
  if (effective === "active" || effective === "trialing") return "studio";
  if (own && NEEDS_PAYMENT_FIX.has(own)) return "payment_problem";
  if (own || artist.stripeSubscriptionId) return "ended";
  return "none";
}

/** What still stops clients from booking this artist. Empty means they're ready. */
export function missingSetup(plan: PlanKind, hasTattooHours: boolean): string[] {
  const missing: string[] = [];
  if (plan === "none") missing.push("Start a plan");
  if (!hasTattooHours) missing.push("Set weekly hours");
  return missing;
}
