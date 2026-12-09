/**
 * Turns a Stripe webhook event into the change it means for an artist's
 * stored subscription, or null when the event is nothing we track.
 *
 * Plain data in, plain data out (no Stripe SDK, no database), so it can be
 * tested on its own; app/api/billing/webhook/route.ts does the I/O.
 */

/** Which artist row an event belongs to. */
export type ArtistMatch =
  | { by: "artistId"; artistId: string }
  | { by: "customer"; customerId: string };

export type SubscriptionChange = {
  match: ArtistMatch;
  data: {
    stripeCustomerId?: string;
    stripeSubscriptionId?: string | null;
    stripeSubscriptionStatus: string | null;
  };
};

type IdOrObject = string | { id: string } | null | undefined;

function idOf(value: IdOrObject): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id ?? null;
}

type MinimalEvent = {
  type: string;
  data: { object: Record<string, unknown> };
};

export function subscriptionChangeFor(event: MinimalEvent): SubscriptionChange | null {
  const obj = event.data.object;

  switch (event.type) {
    // Covers an artist who pays and closes the tab before Stripe sends them
    // back to /api/billing/confirm: the account still gets unlocked.
    case "checkout.session.completed": {
      if (obj.mode !== "subscription") return null;
      const artistId = typeof obj.client_reference_id === "string" ? obj.client_reference_id : null;
      const customerId = idOf(obj.customer as IdOrObject);
      const subscriptionId = idOf(obj.subscription as IdOrObject);
      if (!artistId || !customerId || !subscriptionId) return null;
      // The session doesn't carry the subscription's status; a new
      // subscription with a trial starts as "trialing", and the
      // customer.subscription.* event that follows sets the real value.
      return {
        match: { by: "artistId", artistId },
        data: {
          stripeCustomerId: customerId,
          stripeSubscriptionId: subscriptionId,
          stripeSubscriptionStatus: "trialing",
        },
      };
    }

    // Trial ending, renewals, failed payments (past_due/unpaid), plan
    // cancelled at period end, resubscribing — all arrive as one of these.
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const customerId = idOf(obj.customer as IdOrObject);
      const subscriptionId = typeof obj.id === "string" ? obj.id : null;
      const status = typeof obj.status === "string" ? obj.status : null;
      if (!customerId || !subscriptionId) return null;
      return {
        match: { by: "customer", customerId },
        data: {
          stripeSubscriptionId: subscriptionId,
          stripeSubscriptionStatus: event.type === "customer.subscription.deleted" ? "canceled" : status,
        },
      };
    }

    default:
      return null;
  }
}
