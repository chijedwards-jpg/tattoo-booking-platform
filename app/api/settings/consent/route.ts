import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { MAX_FORM_BODY } from "@/lib/consent";

const Schema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(1).max(120),
  body: z.string().max(MAX_FORM_BODY),
  askDateOfBirth: z.boolean(),
});

/** Saves the artist's own consent form. */
export async function PUT(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the title and form text." }, { status: 400 });
  if (parsed.data.enabled && parsed.data.body.trim().length < 20) {
    return NextResponse.json({ error: "Write your form text before turning it on." }, { status: 400 });
  }

  await prisma.consentForm.upsert({
    where: { artistId },
    create: { artistId, ...parsed.data },
    update: parsed.data,
  });
  return NextResponse.json({ ok: true });
}
