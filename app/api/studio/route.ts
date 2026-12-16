import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { resetOwnerSeats, uniqueStudioSlug } from "@/lib/studio";

const Schema = z.object({ name: z.string().trim().min(2, "Give the studio a name").max(80) });

/** Starts a studio, with the signed-in artist as its owner. */
export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.errors[0]?.message ?? "Invalid name" }, { status: 400 });

  const artist = await prisma.artist.findUnique({ where: { id: artistId }, select: { studioId: true } });
  if (!artist) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  if (artist.studioId) return NextResponse.json({ error: "You're already in a studio." }, { status: 409 });

  const slug = await uniqueStudioSlug(parsed.data.name);
  const studio = await prisma.studio.create({
    data: { name: parsed.data.name, slug, ownerId: artistId, members: { connect: { id: artistId } } },
  });
  return NextResponse.json({ studio: { id: studio.id, name: studio.name, slug: studio.slug } });
}

const RenameSchema = Schema;

/** Renames the studio (owner only). */
export async function PATCH(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const parsed = RenameSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.errors[0]?.message ?? "Invalid name" }, { status: 400 });

  const updated = await prisma.studio.updateMany({ where: { ownerId: artistId }, data: { name: parsed.data.name } });
  if (updated.count === 0) return NextResponse.json({ error: "Only the studio owner can rename it." }, { status: 403 });
  return NextResponse.json({ ok: true });
}

/**
 * Closes the studio (owner only). Every artist goes back to their own
 * account; anyone without their own plan then needs one to keep booking.
 */
export async function DELETE() {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const studio = await prisma.studio.findUnique({ where: { ownerId: artistId }, select: { id: true } });
  if (!studio) return NextResponse.json({ error: "Only the studio owner can close it." }, { status: 403 });

  await prisma.$transaction([
    prisma.artist.updateMany({ where: { studioId: studio.id }, data: { studioId: null } }),
    prisma.studio.delete({ where: { id: studio.id } }),
  ]);
  await resetOwnerSeats(artistId);
  return NextResponse.json({ ok: true });
}
