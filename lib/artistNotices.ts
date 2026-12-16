import { prisma } from "./db";

/**
 * Puts a note on the artist's dashboard about a message that didn't go
 * through. Never throws: it's called from places where something already
 * failed, and the booking or request itself must still succeed. The same
 * note isn't added twice while an earlier copy is still showing.
 */
export async function noteDeliveryProblem(artistId: string, message: string, link?: string | null): Promise<void> {
  try {
    const open = await prisma.artistNotice.findFirst({
      where: { artistId, message, dismissedAt: null },
      select: { id: true },
    });
    if (open) return;
    await prisma.artistNotice.create({ data: { artistId, message: message.slice(0, 500), link: link ?? null } });
  } catch (err) {
    console.error("Failed to save a dashboard notice for the artist:", err);
  }
}
