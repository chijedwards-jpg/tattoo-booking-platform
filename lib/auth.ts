import { createHash, createHmac, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";

const SESSION_COOKIE = "artist_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET is not set in .env");
  }
  return secret;
}

// --- Passwords -------------------------------------------------------------

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// --- Sessions ----------------------------------------------------------------
//
// A session cookie is the artist's ID, when it was issued, and an HMAC
// signature, so we don't need a session table. Anyone can read the cookie,
// but they can't forge one without the server's secret.
//
// The signature also covers a fingerprint of the artist's current password
// hash, so changing or resetting the password signs out every other device,
// and the issue time lets the server refuse a cookie older than 30 days
// even if a browser kept it longer.

function sign(value: string): string {
  return createHmac("sha256", getSecret()).update(value).digest("hex");
}

/** Short fingerprint of the password hash; never the hash itself. */
function passwordFingerprint(passwordHash: string): string {
  return createHash("sha256").update(passwordHash).digest("hex").slice(0, 32);
}

function sessionSignature(artistId: string, issuedAt: number, passwordHash: string): string {
  return sign(`session:${artistId}:${issuedAt}:${passwordFingerprint(passwordHash)}`);
}

export function makeSessionToken(artistId: string, passwordHash: string, now = Date.now()): string {
  const issuedAt = Math.floor(now / 1000);
  return `${artistId}.${issuedAt}.${sessionSignature(artistId, issuedAt, passwordHash)}`;
}

/** Reads the artist ID out of a cookie before it's checked, so the caller can look the artist up. */
export function readSessionToken(token: string): { artistId: string; issuedAt: number } | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [artistId, issued] = parts;
  const issuedAt = Number(issued);
  if (!artistId || !Number.isInteger(issuedAt)) return null;
  return { artistId, issuedAt };
}

export function verifySessionToken(token: string, passwordHash: string, now = Date.now()): string | null {
  const read = readSessionToken(token);
  if (!read) return null;
  const ageSeconds = now / 1000 - read.issuedAt;
  if (ageSeconds > SESSION_MAX_AGE_SECONDS || ageSeconds < -300) return null;

  const signature = token.split(".")[2];
  const expected = sessionSignature(read.artistId, read.issuedAt, passwordHash);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  return read.artistId;
}

async function passwordHashFor(artistId: string): Promise<string | null> {
  const artist = await prisma.artist.findUnique({ where: { id: artistId }, select: { passwordHash: true } });
  return artist?.passwordHash ?? null;
}

export async function createSession(artistId: string) {
  const passwordHash = await passwordHashFor(artistId);
  if (!passwordHash) throw new Error("Cannot start a session for an unknown artist");
  const token = makeSessionToken(artistId, passwordHash);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
  });
}

export async function destroySession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

/** Returns the logged-in artist's ID, or null if not logged in / invalid session. */
export async function getSessionArtistId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const read = readSessionToken(token);
  if (!read) return null;
  const passwordHash = await passwordHashFor(read.artistId);
  if (!passwordHash) return null;
  return verifySessionToken(token, passwordHash);
}
