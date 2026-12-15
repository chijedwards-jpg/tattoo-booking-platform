import { createHmac, timingSafeEqual } from "crypto";

/**
 * Password reset links without a database table.
 *
 * A token is the artist's ID and an expiry time, signed with the server's
 * secret together with the artist's CURRENT password hash. That gives three
 * properties for free:
 *  - it can't be forged without the secret;
 *  - it stops working when it expires;
 *  - it works once: setting a new password changes the hash, so the
 *    signature no longer matches and the same link is dead.
 *
 * Plain functions with the secret passed in, so the tests run without
 * Next.js or a database.
 */

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

function signature(secret: string, artistId: string, expiresAt: number, passwordHash: string): string {
  return createHmac("sha256", secret)
    .update(`password-reset:${artistId}:${expiresAt}:${passwordHash}`)
    .digest("base64url");
}

export function createResetToken(
  secret: string,
  artist: { id: string; passwordHash: string },
  now = Date.now()
): string {
  const expiresAt = now + RESET_TOKEN_TTL_MS;
  const payload = Buffer.from(`${artist.id}:${expiresAt}`).toString("base64url");
  return `${payload}.${signature(secret, artist.id, expiresAt, artist.passwordHash)}`;
}

/** Reads the artist ID out of a token, before it's verified, so the caller can look the artist up. */
export function readResetToken(token: string): { artistId: string; expiresAt: number } | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const decoded = Buffer.from(payload, "base64url").toString("utf8");
  const sep = decoded.lastIndexOf(":");
  if (sep <= 0) return null;
  const artistId = decoded.slice(0, sep);
  const expiresAt = Number(decoded.slice(sep + 1));
  if (!artistId || !Number.isFinite(expiresAt)) return null;
  return { artistId, expiresAt };
}

export function verifyResetToken(
  secret: string,
  token: string,
  artist: { id: string; passwordHash: string },
  now = Date.now()
): boolean {
  const parsed = readResetToken(token);
  if (!parsed || parsed.artistId !== artist.id || parsed.expiresAt < now) return false;
  const sig = token.split(".")[1];
  const expected = signature(secret, artist.id, parsed.expiresAt, artist.passwordHash);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
