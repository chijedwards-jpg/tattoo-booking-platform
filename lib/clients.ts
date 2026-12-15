import { prisma } from "./db";

/**
 * A client belongs to an artist once they've sent that artist a request or
 * booked with them, or once
 * they've imported the client from a file. Client rows are shared between artists, so every
 * client-record route checks this before reading or writing anything.
 */
export async function artistHasClient(artistId: string, clientId: string): Promise<boolean> {
  const link = await prisma.client.findFirst({
    where: {
      id: clientId,
      OR: [
        { submissions: { some: { artistId } } },
        { appointments: { some: { artistId } } },
        { artistLinks: { some: { artistId } } },
      ],
    },
    select: { id: true },
  });
  return link != null;
}

/**
 * The name and phone an artist should see for a client. Once the client has
 * sent this artist a request or booked with them, it's what the client gave.
 * Before that (an imported client) it's only what the artist's own file said,
 * so an artist can't learn details another artist's client gave by importing
 * their email.
 */
export function clientContactFor(
  client: { name: string | null; phone: string | null },
  link: { name: string | null; phone: string | null } | null | undefined,
  hasOwnActivity: boolean
): { name: string | null; phone: string | null } {
  if (hasOwnActivity) return { name: client.name ?? link?.name ?? null, phone: client.phone ?? link?.phone ?? null };
  return { name: link?.name ?? null, phone: link?.phone ?? null };
}
