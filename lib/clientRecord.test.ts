import { contactUpdateForExisting, normalizeEmail } from "./clientRecord";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

const now = new Date("2026-12-16T00:00:00Z");
const saved = { name: "Jo Smith", phone: "(801) 555-0100" };

const stranger = contactUpdateForExisting(saved, { name: "Someone Else", phone: "801-555-9999", textConsent: true }, now);
assert(stranger.name === undefined, "a form can't rename a saved client");
assert(stranger.phone === undefined, "a form can't change a saved client's phone");
assert(stranger.smsConsent === undefined, "a different phone can't turn texts on for the saved one");

const stranger2 = contactUpdateForExisting(saved, { phone: "801-555-9999", textConsent: false }, now);
assert(stranger2.smsConsent === undefined, "a different phone can't turn texts off either");

const same = contactUpdateForExisting(saved, { phone: "801.555.0100", textConsent: true }, now);
assert(same.smsConsent === true, "the same phone can opt in to texts");
const sameOff = contactUpdateForExisting(saved, { phone: "8015550100", textConsent: false }, now);
assert(sameOff.smsConsent === false, "the same phone can opt out of texts");

const blank = contactUpdateForExisting({ name: null, phone: null }, { name: "Jo", phone: "801-555-0100", textConsent: true }, now);
assert(blank.name === "Jo" && blank.phone === "801-555-0100", "blank details get filled in");
assert(blank.smsConsent === true, "and the new phone's text opt-in is saved");

assert(Object.keys(contactUpdateForExisting(saved, {}, now)).length === 0, "nothing given, nothing changed");
assert(normalizeEmail("  Jo@Example.COM ") === "jo@example.com", "emails are matched without capital letters");
