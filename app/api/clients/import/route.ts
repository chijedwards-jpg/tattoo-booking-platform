import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { MAX_IMPORT_BYTES, readClientCsv } from "@/lib/csvImport";

const Schema = z.object({ csv: z.string().min(1).max(MAX_IMPORT_BYTES) });

/**
 * Adds clients from a CSV file to the signed-in artist's client list.
 *
 * Client rows are shared between artists (one row per email), so an import
 * never changes a client row: new clients are created with their email only,
 * and the file's name and phone are kept on this artist's link, shown only to
 * this artist. Imported clients are never opted in to texts, and nothing is
 * sent to them.
 */
export async function POST(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  if (!checkRateLimit(`client-import:${artistId}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many imports. Try again in an hour." }, { status: 429 });
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That file is empty or too big (1 MB limit)." }, { status: 400 });

  const result = readClientCsv(parsed.data.csv);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const emails = result.rows.map((r) => r.email);
  // Match existing clients without regard to capital letters, so an import
  // never makes a second record for someone already saved as Jo@Example.com.
  const existing = await prisma.client.findMany({
    where: { email: { in: emails, mode: "insensitive" } },
    select: { id: true, email: true },
    orderBy: { createdAt: "asc" },
  });
  const idByEmail = new Map<string, string>();
  for (const c of existing) {
    const key = c.email.toLowerCase();
    if (!idByEmail.has(key)) idByEmail.set(key, c.id);
  }

  const toCreate = result.rows.filter((r) => !idByEmail.has(r.email));
  if (toCreate.length > 0) {
    await prisma.client.createMany({
      data: toCreate.map((r) => ({ email: r.email })),
      skipDuplicates: true,
    });
    const created = await prisma.client.findMany({
      where: { email: { in: toCreate.map((r) => r.email) } },
      select: { id: true, email: true },
    });
    for (const c of created) idByEmail.set(c.email, c.id);
  }

  const linkRows = result.rows
    .map((r) => ({ clientId: idByEmail.get(r.email), name: r.name, phone: r.phone }))
    .filter((r): r is { clientId: string; name: string | null; phone: string | null } => !!r.clientId);
  const clientIds = linkRows.map((r) => r.clientId);
  const alreadyLinked = new Set(
    (
      await prisma.artistClient.findMany({ where: { artistId, clientId: { in: clientIds } }, select: { clientId: true } })
    ).map((l) => l.clientId)
  );

  await prisma.artistClient.createMany({
    data: linkRows.map((r) => ({ artistId, clientId: r.clientId, source: "IMPORT", name: r.name, phone: r.phone })),
    skipDuplicates: true,
  });

  // Notes from the file become this artist's private notes, once per client.
  const notes = result.rows
    .filter((r) => r.notes && !alreadyLinked.has(idByEmail.get(r.email) ?? ""))
    .map((r) => ({ artistId, clientId: idByEmail.get(r.email)!, body: r.notes! }))
    .filter((n) => n.clientId);
  if (notes.length > 0) await prisma.clientNote.createMany({ data: notes });

  return NextResponse.json({
    ok: true,
    added: clientIds.length - alreadyLinked.size,
    alreadyOnList: alreadyLinked.size,
    skippedNoEmail: result.skippedNoEmail,
    skippedDuplicate: result.skippedDuplicate,
    tooMany: result.tooMany,
  });
}
