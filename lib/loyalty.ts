import { randomBytes } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { appUrl } from "./reminders";

export { INVITE_COOKIE_NAME as INVITE_COOKIE } from "./inviteCookie";

export { STAMP_OPTIONS, HEALED_WEEK_OPTIONS } from "./loyaltyOptions";

/** Don't send a healed-up check-in for tattoos that crossed the line longer ago than this. */
export const HEALED_CHECK_IN_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export const DEFAULT_PROGRAM = {
  enabled: false,
  stampsForReward: 5,
  reward: "A free flash piece",
  friendStamps: true,
  healedCheckInWeeks: null as number | null,
};

export type ProgramSettings = typeof DEFAULT_PROGRAM;

// Letters and digits that can't be mixed up when someone reads a code aloud.
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function newInviteCode(length = 8): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

export function newCardToken(): string {
  return randomBytes(24).toString("base64url");
}

export function cardLink(token: string): string {
  return `${appUrl()}/card/${token}`;
}

export function inviteLink(artistSlug: string, inviteCode: string): string {
  return `${appUrl()}/a/${artistSlug}?invite=${inviteCode}`;
}

/** Only codes shaped like ours are ever looked up. */
export function isInviteCode(value: string | null | undefined): value is string {
  return !!value && /^[a-z2-9]{6,12}$/.test(value);
}

/**
 * Where a card stands, from what's been counted.
 *  - tattoos: the client's finished tattoos with this artist
 *  - friends: friends they invited whose first tattoo with this artist is done
 * Each full card is one reward; rewards handed out come off the total.
 */
export function cardProgress(p: {
  tattoos: number;
  friends: number;
  rewardsUsed: number;
  stampsForReward: number;
  friendStamps: boolean;
}) {
  const perReward = Math.max(1, p.stampsForReward);
  const earned = p.tattoos + (p.friendStamps ? p.friends : 0);
  const balance = Math.max(0, earned - p.rewardsUsed * perReward);
  const rewardsReady = Math.floor(balance / perReward);
  // A ready reward shows as a full card until the artist hands it out.
  const filled = rewardsReady > 0 ? perReward : balance % perReward;
  return { earned, rewardsReady, filled, perReward, toGo: rewardsReady > 0 ? 0 : perReward - filled };
}

// A tattoo counts once it's done: marked completed, or past its end time
// and never closed out as a no-show or cancellation.
export function finishedTattooWhere(artistId: string, now = new Date()): Prisma.AppointmentWhereInput {
  return {
    artistId,
    type: "TATTOO",
    OR: [{ status: "COMPLETED" }, { status: "SCHEDULED", endTime: { lte: now } }],
  };
}

export async function getProgram(artistId: string): Promise<ProgramSettings> {
  const program = await prisma.loyaltyProgram.findUnique({ where: { artistId } });
  if (!program) return { ...DEFAULT_PROGRAM };
  return {
    enabled: program.enabled,
    stampsForReward: program.stampsForReward,
    reward: program.reward,
    friendStamps: program.friendStamps,
    healedCheckInWeeks: program.healedCheckInWeeks,
  };
}

/** The client's card with this artist, made the first time it's needed. */
export async function getOrCreateCard(artistId: string, clientId: string) {
  const existing = await prisma.loyaltyCard.findUnique({ where: { artistId_clientId: { artistId, clientId } } });
  if (existing) return existing;
  try {
    return await prisma.loyaltyCard.create({
      data: { artistId, clientId, token: newCardToken(), inviteCode: newInviteCode() },
    });
  } catch {
    // Two requests made it at the same moment (or, very rarely, the code
    // was taken) — whichever card exists now is the one.
    const card = await prisma.loyaltyCard.findUnique({ where: { artistId_clientId: { artistId, clientId } } });
    if (card) return card;
    return prisma.loyaltyCard.create({
      data: { artistId, clientId, token: newCardToken(), inviteCode: newInviteCode(10) },
    });
  }
}

/** Counts a card's stamps and works out where it stands. */
export async function cardStatus(card: { id: string; artistId: string; clientId: string; rewardsUsed: number }, program: ProgramSettings, now = new Date()) {
  const [tattoos, invited] = await Promise.all([
    prisma.appointment.count({ where: { ...finishedTattooWhere(card.artistId, now), clientId: card.clientId } }),
    prisma.loyaltyCard.findMany({
      where: { invitedById: card.id },
      select: {
        clientId: true,
        createdAt: true,
        client: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const friendsDone = invited.length
    ? await prisma.appointment.groupBy({
        by: ["clientId"],
        where: { ...finishedTattooWhere(card.artistId, now), clientId: { in: invited.map((i) => i.clientId) } },
      })
    : [];
  const doneIds = new Set(friendsDone.map((f) => f.clientId));

  const progress = cardProgress({
    tattoos,
    friends: doneIds.size,
    rewardsUsed: card.rewardsUsed,
    stampsForReward: program.stampsForReward,
    friendStamps: program.friendStamps,
  });

  return {
    tattoos,
    friends: invited.map((i) => ({
      clientId: i.clientId,
      name: i.client.name?.trim() || i.client.email,
      firstName: i.client.name?.trim().split(/\s+/)[0] || null,
      tattooDone: doneIds.has(i.clientId),
    })),
    ...progress,
  };
}

/**
 * A friend opened a client's invite link and then sent a request or booked.
 * Links the friend's card to the inviter's, once, and only for someone new
 * to this artist. Never throws: an invite must not break a booking.
 */
export async function recordInvite(p: { artistId: string; clientId: string; code: string | null | undefined }) {
  if (!isInviteCode(p.code)) return;
  try {
    const inviter = await prisma.loyaltyCard.findUnique({ where: { inviteCode: p.code } });
    if (!inviter || inviter.artistId !== p.artistId || inviter.clientId === p.clientId) return;

    // Someone who'd already had a tattoo here wasn't brought in by the invite.
    const before = await prisma.appointment.count({
      where: { ...finishedTattooWhere(p.artistId), clientId: p.clientId },
    });
    if (before > 0) return;

    const card = await getOrCreateCard(p.artistId, p.clientId);
    if (card.invitedById || card.id === inviter.invitedById) return;
    await prisma.loyaltyCard.updateMany({
      where: { id: card.id, invitedById: null },
      data: { invitedById: inviter.id },
    });
  } catch (err) {
    console.error("Failed to record invite:", err);
  }
}

/**
 * Stamps for many clients at once (the clients list), in a fixed number of
 * queries. Clients without a card yet still show the tattoos they've had.
 */
export async function cardSummaries(artistId: string, clientIds: string[], program: ProgramSettings, now = new Date()) {
  const result = new Map<string, ReturnType<typeof cardProgress>>();
  if (!clientIds.length) return result;

  const [tattooCounts, cards] = await Promise.all([
    prisma.appointment.groupBy({
      by: ["clientId"],
      where: { ...finishedTattooWhere(artistId, now), clientId: { in: clientIds } },
      _count: { _all: true },
    }),
    prisma.loyaltyCard.findMany({
      where: { artistId, clientId: { in: clientIds } },
      select: { id: true, clientId: true, rewardsUsed: true },
    }),
  ]);

  const friendCounts = new Map<string, number>();
  if (program.friendStamps && cards.length) {
    const invited = await prisma.loyaltyCard.findMany({
      where: { invitedById: { in: cards.map((c) => c.id) } },
      select: { clientId: true, invitedById: true },
    });
    if (invited.length) {
      const done = await prisma.appointment.groupBy({
        by: ["clientId"],
        where: { ...finishedTattooWhere(artistId, now), clientId: { in: invited.map((i) => i.clientId) } },
      });
      const doneIds = new Set(done.map((d) => d.clientId));
      for (const i of invited) {
        if (i.invitedById && doneIds.has(i.clientId)) {
          friendCounts.set(i.invitedById, (friendCounts.get(i.invitedById) ?? 0) + 1);
        }
      }
    }
  }

  const tattoosBy = new Map(tattooCounts.map((t) => [t.clientId, t._count._all]));
  const cardBy = new Map(cards.map((c) => [c.clientId, c]));
  for (const clientId of clientIds) {
    const card = cardBy.get(clientId);
    result.set(
      clientId,
      cardProgress({
        tattoos: tattoosBy.get(clientId) ?? 0,
        friends: card ? friendCounts.get(card.id) ?? 0 : 0,
        rewardsUsed: card?.rewardsUsed ?? 0,
        stampsForReward: program.stampsForReward,
        friendStamps: program.friendStamps,
      })
    );
  }
  return result;
}
