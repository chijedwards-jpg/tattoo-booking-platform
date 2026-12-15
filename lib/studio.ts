import { randomBytes } from "crypto";
import { prisma } from "./db";

/**
 * Studio plan: several artists under one shop account. The owner starts the
 * studio and sends each artist a one-time join link. Everyone in the studio
 * is covered by the owner's subscription, which Stripe bills per artist
 * (its quantity follows the number of artists, see syncStudioSeats).
 */

export const INVITE_DAYS = 7;

export function newInviteToken(): string {
  return randomBytes(24).toString("base64url");
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "studio"
  );
}

export async function uniqueStudioSlug(name: string): Promise<string> {
  const base = slugify(name);
  for (let n = 1; n < 50; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await prisma.studio.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${randomBytes(3).toString("hex")}`;
}

/** Seats on the owner's Stripe subscription: one per artist in the studio. */
export async function studioSeatCount(studioId: string): Promise<number> {
  return prisma.artist.count({ where: { studioId } });
}

/**
 * Sets the owner's subscription quantity to the number of artists in the
 * studio. Never throws: the membership change has already happened, and a
 * Stripe hiccup is logged for the next change (or a manual fix) to correct.
 */
export async function syncStudioSeats(studioId: string): Promise<void> {
  try {
    const studio = await prisma.studio.findUnique({
      where: { id: studioId },
      select: { owner: { select: { stripeSubscriptionId: true } } },
    });
    const subscriptionId = studio?.owner.stripeSubscriptionId;
    if (!subscriptionId || !process.env.STRIPE_SECRET_KEY) return;

    const { getStripe } = await import("./stripe");
    const stripe = getStripe();
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const item = subscription.items.data[0];
    const seats = Math.max(1, await studioSeatCount(studioId));
    if (!item || item.quantity === seats) return;
    await stripe.subscriptionItems.update(item.id, { quantity: seats });
  } catch (err) {
    console.error("Couldn't update studio seats on the owner's subscription:", err);
  }
}

/** The owner's seat count when the studio itself goes away. */
export async function resetOwnerSeats(ownerId: string): Promise<void> {
  try {
    const owner = await prisma.artist.findUnique({ where: { id: ownerId }, select: { stripeSubscriptionId: true } });
    if (!owner?.stripeSubscriptionId || !process.env.STRIPE_SECRET_KEY) return;
    const { getStripe } = await import("./stripe");
    const stripe = getStripe();
    const subscription = await stripe.subscriptions.retrieve(owner.stripeSubscriptionId);
    const item = subscription.items.data[0];
    if (item && item.quantity !== 1) await stripe.subscriptionItems.update(item.id, { quantity: 1 });
  } catch (err) {
    console.error("Couldn't reset the owner's seats:", err);
  }
}

export type InviteState = "ok" | "missing" | "used" | "expired";

export function inviteState(invite: { usedAt: Date | null; expiresAt: Date } | null, now = new Date()): InviteState {
  if (!invite) return "missing";
  if (invite.usedAt) return "used";
  if (invite.expiresAt <= now) return "expired";
  return "ok";
}
