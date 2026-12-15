import { createResetToken, readResetToken, verifyResetToken, RESET_TOKEN_TTL_MS } from "./passwordReset";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const secret = "test-secret";
const artist = { id: "artist_123", passwordHash: "$2a$10$oldhash" };
const now = 1_800_000_000_000;

const token = createResetToken(secret, artist, now);

assert(readResetToken(token)?.artistId === artist.id, "token carries the artist ID");
assert(verifyResetToken(secret, token, artist, now + 1000), "fresh token verifies");
assert(!verifyResetToken(secret, token, artist, now + RESET_TOKEN_TTL_MS + 1), "expired token is refused");
assert(
  !verifyResetToken(secret, token, { ...artist, passwordHash: "$2a$10$newhash" }, now + 1000),
  "token stops working once the password changes (single use)"
);
assert(!verifyResetToken("other-secret", token, artist, now + 1000), "token signed with another secret is refused");
assert(
  !verifyResetToken(secret, token, { ...artist, id: "artist_999" }, now + 1000),
  "token for one artist can't reset another"
);

const [payload, sig] = token.split(".");
const forgedPayload = Buffer.from(`artist_999:${now + RESET_TOKEN_TTL_MS}`).toString("base64url");
assert(
  !verifyResetToken(secret, `${forgedPayload}.${sig}`, { id: "artist_999", passwordHash: artist.passwordHash }, now),
  "swapping the artist ID in the token breaks the signature"
);
assert(readResetToken("garbage") === null, "garbage token reads as null");
assert(!verifyResetToken(secret, `${payload}.`, artist, now), "token with no signature is refused");
