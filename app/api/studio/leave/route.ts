import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { syncStudioSeats } from "@/lib/studio";

/** A member leaves their studio. The owner closes it instead. */
export async function POST() {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { studioId: true, ownedStudio: { select: { id: true } } },
  });
  if (!artist?.studioId) return NextResponse.json({ error: "You're not in a studio." }, { status: 400 });
  if (artist.ownedStudio) return NextResponse.json({ error: "You own this studio. Close it instead." }, { status: 400 });

  await prisma.artist.update({ where: { id: artistId }, data: { studioId: null } });
  await syncStudioSeats(artist.studioId);
  return NextResponse.json({ ok: true });
}
