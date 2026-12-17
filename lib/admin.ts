import { notFound, redirect } from "next/navigation";
import { prisma } from "./db";
import { getSessionArtistId } from "./auth";
import { isAdminEmail } from "./adminAccess";

/**
 * Call first in every admin page. Anyone signed in who isn't an admin gets
 * the ordinary "not found" page, so the page doesn't announce itself.
 */
export async function requireAdmin(): Promise<{ id: string; timeZone: string | null }> {
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");
  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { id: true, email: true, timeZone: true },
  });
  if (!artist || !isAdminEmail(artist.email)) notFound();
  return { id: artist.id, timeZone: artist.timeZone };
}
