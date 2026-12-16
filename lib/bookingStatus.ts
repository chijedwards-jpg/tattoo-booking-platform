import type { SubmissionStatus } from "@prisma/client";

/** Submission statuses a client is allowed to book an appointment against. */
export const BOOKABLE_STATUSES: SubmissionStatus[] = ["GREEN_AUTO_BOOKABLE", "APPROVED"];

/**
 * Whether deleting a request may take its appointment with it. A scheduled
 * one has to be cancelled first; a finished or no-show one is the artist's
 * record (with the client's review and stamps), so the request stays. Only
 * a cancelled appointment, with nothing left to lose, goes with the request.
 */
export type RequestDeleteVerdict = "ok" | "cancel_first" | "keep_record";

export function requestDeleteVerdict(appointmentStatus: string): RequestDeleteVerdict {
  if (appointmentStatus === "SCHEDULED") return "cancel_first";
  if (appointmentStatus === "COMPLETED" || appointmentStatus === "NO_SHOW") return "keep_record";
  return "ok";
}

export const REQUEST_DELETE_MESSAGES: Record<Exclude<RequestDeleteVerdict, "ok">, string> = {
  cancel_first: "Cancel the appointment before deleting this submission.",
  keep_record:
    "This request has a finished or no-show appointment, so it stays as your record of it (with any review and stamps).",
};
