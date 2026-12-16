import { FLASH_HOLD_HOURS, flashHoldExpired } from "./flashHoldRule";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("ok:", msg);
}

const now = new Date("2026-12-16T18:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000);
const base = {
  status: "SCHEDULED",
  depositPaid: false,
  confirmationStatus: "PENDING",
  createdAt: hoursAgo(FLASH_HOLD_HOURS + 1),
  startTime: new Date(now.getTime() + 3 * 86400_000),
};

assert(flashHoldExpired(base, now), "a day-old booking with no deposit and no confirm is released");
assert(!flashHoldExpired({ ...base, createdAt: hoursAgo(5) }, now), "a booking made a few hours ago keeps its hold");
assert(!flashHoldExpired({ ...base, depositPaid: true }, now), "a paid deposit keeps the booking");
assert(!flashHoldExpired({ ...base, confirmationStatus: "CONFIRMED" }, now), "a confirm click keeps the booking");
assert(!flashHoldExpired({ ...base, confirmationStatus: "RESCHEDULE_REQUESTED" }, now), "a reschedule request keeps the booking");
assert(!flashHoldExpired({ ...base, startTime: hoursAgo(1) }, now), "a past appointment is left alone");
assert(!flashHoldExpired({ ...base, status: "CANCELLED" }, now), "an already cancelled booking is left alone");
