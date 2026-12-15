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

export function acceptsClientBookings(artist: {
  slug: string;
  stripeSubscriptionStatus: string | null;
}): boolean {
  if (ALWAYS_OPEN_SLUGS.has(artist.slug)) return true;
  return artist.stripeSubscriptionStatus != null && OPEN_STATUSES.has(artist.stripeSubscriptionStatus);
}
