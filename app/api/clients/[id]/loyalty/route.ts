import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { artistHasClient } from "@/lib/clients";
import { cardStatus, getOrCreateCard, getProgram } from "@/lib/loyalty";

const Schema = z.object({ action: z.enum(["USE_REWARD", "UNDO_REWARD"]) });

/**
 * The artist hands out a reward from a client's full card (or takes back
 * one marked by mistake).
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  if (!(await artistHasClient(artistId, params.id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const program = await getProgram(artistId);
  if (!program.enabled) {
    return NextResponse.json({ error: "Turn on the loyalty card first." }, { status: 400 });
  }
  const card = await getOrCreateCard(artistId, params.id);

  if (parsed.data.action === "UNDO_REWARD") {
    const undone = await prisma.loyaltyCard.updateMany({
      where: { id: card.id, rewardsUsed: { gt: 0 } },
      data: { rewardsUsed: { decrement: 1 } },
    });
    if (undone.count === 0) return NextResponse.json({ error: "No reward to undo." }, { status: 409 });
    return NextResponse.json({ ok: true });
  }

  const status = await cardStatus(card, program);
  if (status.rewardsReady < 1) {
    return NextResponse.json({ error: "This card isn't full yet." }, { status: 409 });
  }
  // Conditional on the count we checked, so a double click hands out one reward.
  const used = await prisma.loyaltyCard.updateMany({
    where: { id: card.id, rewardsUsed: card.rewardsUsed },
    data: { rewardsUsed: { increment: 1 }, lastRewardUsedAt: new Date() },
  });
  if (used.count === 0) return NextResponse.json({ error: "That reward was just marked used." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
