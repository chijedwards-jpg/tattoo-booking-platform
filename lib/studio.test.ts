import { inviteState, newInviteToken } from "./studio";
import { studioJoinNext } from "./joinRedirect";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const now = new Date("2026-12-15T12:00:00Z");
const later = new Date("2026-12-20T12:00:00Z");
const earlier = new Date("2026-12-10T12:00:00Z");

assert(inviteState(null, now) === "missing", "no invite");
assert(inviteState({ usedAt: null, expiresAt: later }, now) === "ok", "fresh invite works");
assert(inviteState({ usedAt: earlier, expiresAt: later }, now) === "used", "used invite doesn't work again");
assert(inviteState({ usedAt: null, expiresAt: earlier }, now) === "expired", "expired invite doesn't work");

const token = newInviteToken();
assert(/^[A-Za-z0-9_-]{32}$/.test(token), "invite tokens are 32 url-safe characters");
assert(newInviteToken() !== token, "each token is new");

assert(studioJoinNext(`/studio/join/${token}`) === `/studio/join/${token}`, "a join link is allowed after login");
assert(studioJoinNext("https://evil.example/studio/join/" + token) === null, "another site isn't");
assert(studioJoinNext("//evil.example") === null, "a protocol-relative link isn't");
assert(studioJoinNext("/dashboard/settings/billing") === null, "other pages aren't");
assert(studioJoinNext(`/studio/join/${token}/../../x`) === null, "path tricks aren't");

console.log("All studio checks passed.");
