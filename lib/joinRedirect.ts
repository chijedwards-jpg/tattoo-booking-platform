/**
 * Where to send someone after they log in or sign up from a studio invite.
 * Only a studio join link is allowed, so a crafted ?next= can't bounce
 * people to another site or another page of this one.
 */
const JOIN_PATH = /^\/studio\/join\/[A-Za-z0-9_-]{20,64}$/;

export function studioJoinNext(next: string | null | undefined): string | null {
  return next && JOIN_PATH.test(next) ? next : null;
}

/** Browser-only: the join link in the current page's ?next=, if any. */
export function currentJoinNext(): string | null {
  if (typeof window === "undefined") return null;
  return studioJoinNext(new URLSearchParams(window.location.search).get("next"));
}
