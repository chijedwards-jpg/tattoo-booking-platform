import { requestDeleteVerdict } from "./bookingStatus";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("PASS:", msg);
}

assert(requestDeleteVerdict("SCHEDULED") === "cancel_first", "a booked appointment must be cancelled first");
assert(requestDeleteVerdict("COMPLETED") === "keep_record", "a finished appointment and its review are kept");
assert(requestDeleteVerdict("NO_SHOW") === "keep_record", "a no-show appointment is kept");
assert(requestDeleteVerdict("CANCELLED") === "ok", "a cancelled appointment goes with the request");
