import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { syncStudioSeats } from "@/lib/studio";

/** Removes an artist from the studio (owner only). */
export async function DELETE(_req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const studio = await prisma.studio.findUnique({ where: { ownerId: artistId }, select: { id: true } });
  if (!studio) return NextResponse.json({ error: "Only the studio owner can remove artists." }, { status: 403 });
  if (id === artistId) return NextResponse.json({ error: "You can't remove yourself. Close the studio instead." }, { status: 400 });

  const removed = await prisma.artist.updateMany({ where: { id, studioId: studio.id }, data: { studioId: null } });
  if (removed.count === 0) return NextResponse.json({ error: "That artist isn't in your studio." }, { status: 404 });
  await syncStudioSeats(studio.id);
  return NextResponse.json({ ok: true });
}
