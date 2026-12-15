import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { HEALED_WEEK_OPTIONS, STAMP_OPTIONS } from "@/lib/loyalty";

const Schema = z.object({
  enabled: z.boolean(),
  stampsForReward: z.number().int().refine((n) => (STAMP_OPTIONS as readonly number[]).includes(n)),
  reward: z.string().trim().min(1, "Say what the reward is").max(80),
  friendStamps: z.boolean(),
  healedCheckInWeeks: z
    .number()
    .int()
    .refine((n) => (HEALED_WEEK_OPTIONS as readonly number[]).includes(n))
    .nullable(),
});

/** The artist's loyalty card and healed-up check-in settings. */
export async function PUT(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message;
    return NextResponse.json({ error: message && message !== "Invalid input" ? message : "Invalid settings" }, { status: 400 });
  }

  const program = await prisma.loyaltyProgram.upsert({
    where: { artistId },
    update: parsed.data,
    create: { artistId, ...parsed.data },
  });
  return NextResponse.json({ program });
}
