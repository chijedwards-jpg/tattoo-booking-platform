import { prisma } from "./db";

/*
 * A request's photos are stored in the database as text (several megabytes
 * each). These read just what a page needs, so listing requests or loading
 * one photo never pulls every photo along with it.
 */

/** One photo of a request (0-based), with the owning artist for the access check. */
export async function loadOneRequestImage(
  submissionId: string,
  index: number
): Promise<{ artistId: string; image: string | null } | null> {
  const rows = await prisma.$queryRaw<{ artistId: string; image: string | null }[]>`
    SELECT "artistId", "inspirationImages"[${index + 1}] AS image
    FROM "Submission" WHERE id = ${submissionId}`;
  return rows[0] ?? null;
}

/** How many photos each request has, without loading them. */
export async function requestImageCounts(submissionIds: string[]): Promise<Map<string, number>> {
  if (submissionIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<{ id: string; n: number }[]>`
    SELECT id, COALESCE(array_length("inspirationImages", 1), 0)::int AS n
    FROM "Submission" WHERE id = ANY(${submissionIds})`;
  return new Map(rows.map((r) => [r.id, Number(r.n)]));
}
