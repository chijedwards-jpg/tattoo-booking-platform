// The cookie that remembers which client's invite link a friend came in
// through. Kept apart from lib/loyalty.ts so the browser code that sets it
// (app/a/[slug]/RememberInvite) doesn't pull in the database.
export const INVITE_COOKIE_NAME = "qmi_invite";
/** How long an invite link counts after a friend opens it. */
export const INVITE_MAX_AGE_S = 30 * 24 * 60 * 60;
