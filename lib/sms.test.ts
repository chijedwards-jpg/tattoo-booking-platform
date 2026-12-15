import { normalizePhone, sendSms } from "./sms";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

assert(normalizePhone("(801) 555-0123") === "+18015550123", "US number with punctuation");
assert(normalizePhone("801.555.0123") === "+18015550123", "US number with dots");
assert(normalizePhone("1 801 555 0123") === "+18015550123", "US number with leading 1");
assert(normalizePhone("+44 20 7946 0958") === "+442079460958", "international number with +");
assert(normalizePhone("555-0123") === null, "too short is refused");
assert(normalizePhone("123-456-7890") === null, "US area code can't start with 1");
assert(normalizePhone("") === null, "empty is refused");
assert(normalizePhone(undefined) === null, "missing is refused");

async function main() {
  delete process.env.TWILIO_ACCOUNT_SID;
  const r = await sendSms({ to: "8015550123", body: "hi" });
  assert(r.status === "SKIPPED", "skips quietly when Twilio isn't set up");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
