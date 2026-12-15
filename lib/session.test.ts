import { makeSessionToken, readSessionToken, verifySessionToken } from "./auth";
import { escapeHtml } from "./email";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

process.env.SESSION_SECRET = "test-secret-test-secret";
const hash = "$2a$10$currenthash";
const now = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

const token = makeSessionToken("artist_1", hash, now);
assert(readSessionToken(token)?.artistId === "artist_1", "cookie carries the artist ID");
assert(verifySessionToken(token, hash, now + 1000) === "artist_1", "fresh cookie signs you in");
assert(verifySessionToken(token, hash, now + 29 * DAY) === "artist_1", "still signed in after 29 days");
assert(verifySessionToken(token, hash, now + 31 * DAY) === null, "refused after 30 days even if the browser kept it");
assert(verifySessionToken(token, "$2a$10$newhash", now + 1000) === null, "a password change signs out old cookies");

const [id, issued, sig] = token.split(".");
assert(verifySessionToken(`artist_2.${issued}.${sig}`, hash, now) === null, "can't swap in another artist's ID");
assert(verifySessionToken(`${id}.${Number(issued) + 999}.${sig}`, hash, now) === null, "can't change the issue time");
assert(verifySessionToken(`${id}.${sig}`, hash, now) === null, "old two-part cookies are refused");
assert(verifySessionToken("garbage", hash, now) === null, "junk is refused");

assert(escapeHtml(`<a href="x">Ink & Co</a>`) === "&lt;a href=&quot;x&quot;&gt;Ink &amp; Co&lt;/a&gt;", "artist names can't add links or tags to emails");
console.log("All session tests passed");
