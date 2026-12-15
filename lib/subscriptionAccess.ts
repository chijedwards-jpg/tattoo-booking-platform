/**
 * Whether an artist's public page should take new requests and bookings.
 *
 * Open while the artist's platform subscription is trialing or active, and
 * also while a payment is past due: Stripe is still retrying the card then,
 * and the artist's clients shouldn't lose their booking page over a card
 * that's about to go through. Closed with no subscription at all (signed up
 * but never started the trial), or once it's canceled, unpaid or expired.
 *
 * Pure, no Stripe SDK import, so the public pages and the tests can use it.
 */

// The platform's own demo page stays open so it can always be shown off.
const ALWAYS_OPEN_SLUGS = new Set(["demo-artist"]);

const OPEN_STATUSES = new Set(["trialing", "active", "past_due"]);

export const NOT_TAKING_BOOKINGS_MESSAGE =
  "This artist isn't taking requests online right now. Please reach out to them directly.";

/** What a studio member's row needs loaded for the checks below. */
export const STUDIO_COVER_SELECT = {
  select: { owner: { select: { stripeSubscriptionStatus: true } } },
} as const;

type StudioCover = { owner: { stripeSubscriptionStatus: string | null } } | null | undefined;

// Better statuses first. A studio member counts as having whichever is
// better: their own plan, or the studio owner's, which covers them.
const STATUS_RANK = ["active", "trialing", "past_due"];

function rank(status: string | null | undefined): number {
  const i = status ? STATUS_RANK.indexOf(status) : -1;
  return i === -1 ? STATUS_RANK.length : i;
}

/**
 * The subscription status that counts for an artist: their own, or their
 * studio owner's when that's better (the owner's plan pays for everyone in
 * the studio). With no studio loaded it's simply their own.
 */
export function effectiveSubscriptionStatus(artist: {
  stripeSubscriptionStatus: string | null;
  studio?: StudioCover;
}): string | null {
  const own = artist.stripeSubscriptionStatus;
  const owner = artist.studio?.owner.stripeSubscriptionStatus ?? null;
  return rank(owner) < rank(own) ? owner : own;
}

export function acceptsClientBookings(artist: {
  slug: string;
  stripeSubscriptionStatus: string | null;
  studio?: StudioCover;
}): boolean {
  if (ALWAYS_OPEN_SLUGS.has(artist.slug)) return true;
  const status = effectiveSubscriptionStatus(artist);
  return status != null && OPEN_STATUSES.has(status);
}
