"use client";

import { useEffect } from "react";
import { INVITE_COOKIE_NAME, INVITE_MAX_AGE_S } from "@/lib/inviteCookie";

/**
 * Keeps the invite code from a client's share link while their friend looks
 * around (flash pages included), so the request or booking they send counts
 * toward the inviter's loyalty card.
 */
export default function RememberInvite({ code }: { code: string }) {
  useEffect(() => {
    document.cookie = `${INVITE_COOKIE_NAME}=${encodeURIComponent(code)}; path=/; max-age=${INVITE_MAX_AGE_S}; samesite=lax${
      location.protocol === "https:" ? "; secure" : ""
    }`;
  }, [code]);
  return null;
}
