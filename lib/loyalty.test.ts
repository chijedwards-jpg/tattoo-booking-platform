import { cardProgress, isInviteCode, newInviteCode } from "./loyalty";
import { healedCheckInText } from "./sms";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const base = { tattoos: 0, friends: 0, rewardsUsed: 0, stampsForReward: 5, friendStamps: true };

// --- Empty card ---
let p = cardProgress(base);
assert(p.filled === 0 && p.toGo === 5 && p.rewardsReady === 0, "new card has no stamps and 5 to go");

// --- Tattoos and friends both count ---
p = cardProgress({ ...base, tattoos: 2, friends: 1 });
assert(p.earned === 3 && p.filled === 3 && p.toGo === 2, "2 tattoos + 1 friend = 3 stamps");

// --- Friends don't count when the artist turned that off ---
p = cardProgress({ ...base, tattoos: 2, friends: 3, friendStamps: false });
assert(p.filled === 2, "friend stamps off: only tattoos count");

// --- A full card shows full until the reward is handed out ---
p = cardProgress({ ...base, tattoos: 5 });
assert(p.rewardsReady === 1 && p.filled === 5 && p.toGo === 0, "5 of 5 = reward ready, card shows full");

// --- Handing out the reward starts a fresh card ---
p = cardProgress({ ...base, tattoos: 6, rewardsUsed: 1 });
assert(p.rewardsReady === 0 && p.filled === 1 && p.toGo === 4, "after the reward, the 6th tattoo is stamp 1 of the next card");

// --- More than one reward can pile up ---
p = cardProgress({ ...base, tattoos: 10 });
assert(p.rewardsReady === 2, "10 stamps on a 5-stamp card = 2 rewards ready");

// --- Rewards handed out never push the card below zero ---
p = cardProgress({ ...base, tattoos: 1, rewardsUsed: 3 });
assert(p.filled === 0 && p.rewardsReady === 0, "extra rewards used can't make a negative card");

// --- Odd settings are kept safe ---
p = cardProgress({ ...base, tattoos: 3, stampsForReward: 0 });
assert(p.perReward === 1 && p.rewardsReady === 3, "a 0-stamp setting is treated as 1");

// --- Invite codes ---
const code = newInviteCode();
assert(code.length === 8 && isInviteCode(code), "new invite codes are 8 characters and pass the check");
assert(!/[01ilo]/.test(newInviteCode(200)), "invite codes leave out letters that look alike");
assert(!isInviteCode(null) && !isInviteCode(""), "missing code is rejected");
assert(!isInviteCode("abc"), "too short is rejected");
assert(!isInviteCode("ABCDEFGH"), "capital letters are rejected");
assert(!isInviteCode("abcd'; drop"), "anything else is rejected");

// --- Healed-up text ---
const text = healedCheckInText({ artistName: "Maya", bookingUrl: "https://example.com/a/maya" });
assert(text.includes("healed up") && text.includes("https://example.com/a/maya"), "healed-up text has the booking link");
assert(text.endsWith("Reply STOP to stop texts."), "healed-up text ends with the STOP note");

console.log("\nAll loyalty tests passed.");
