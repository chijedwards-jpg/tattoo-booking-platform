/** Plain logic with no server imports, shared by the release job and tests. */

/** How long an unpaid, unconfirmed flash booking holds its slot and design. */
export const FLASH_HOLD_HOURS = 24;

/**
 * A flash booking's hold has run out when, a day after it was made, the
 * client has neither paid the deposit nor clicked "Confirm I'll be there"
 * (or asked to reschedule), and the appointment is still ahead. A fake
 * address can never click the link, so this is what frees the slot.
 */
export function flashHoldExpired(
  appt: {
    status: string;
    depositPaid: boolean;
    confirmationStatus: string;
    createdAt: Date;
    startTime: Date;
  },
  now: Date
): boolean {
  if (appt.status !== "SCHEDULED") return false;
  if (appt.depositPaid) return false;
  if (appt.confirmationStatus !== "PENDING") return false;
  if (appt.startTime <= now) return false;
  return now.getTime() - appt.createdAt.getTime() >= FLASH_HOLD_HOURS * 60 * 60 * 1000;
}
