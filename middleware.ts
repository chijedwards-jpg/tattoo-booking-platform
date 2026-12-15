import { NextRequest, NextResponse } from "next/server";

/**
 * Refuses any request that changes something (POST, PUT, PATCH, DELETE)
 * when the browser says it came from a page on another website. The sign-in
 * cookie is already SameSite=Lax, so this is a second lock on the same door:
 * another site can't make a signed-in artist's browser change their data.
 *
 * Requests with no Origin header (Stripe's webhook, Vercel's cron, curl)
 * pass through to the route, which does its own check.
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function middleware(req: NextRequest) {
  if (SAFE_METHODS.has(req.method)) return NextResponse.next();

  const origin = req.headers.get("origin");
  if (!origin) return NextResponse.next();

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  }

  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  if (originHost !== host) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
