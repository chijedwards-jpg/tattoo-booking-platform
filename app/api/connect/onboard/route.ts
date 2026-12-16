import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { connectOnboardingUrl, ensureConnectAccount } from "@/lib/stripeConnect";
import { appUrl } from "@/lib/reminders";

export const dynamic = "force-dynamic";

async function onboardingUrlFor(artistId: string): Promise<string | null> {
  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { id: true, name: true, email: true, stripeConnectAccountId: true },
  });
  if (!artist) return null;
  const accountId = await ensureConnectAccount(artist);
  return connectOnboardingUrl(accountId);
}

/** The "Connect Stripe" button: sends the artist to Stripe's own sign-up for their account. */
export async function POST() {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  if (!checkRateLimit(`connect-onboard:${artistId}`, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit." }, { status: 429 });
  }
  try {
    const url = await onboardingUrlFor(artistId);
    if (!url) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
    return NextResponse.json({ url });
  } catch (err) {
    console.error("Stripe Connect onboarding failed:", err);
    return NextResponse.json({ error: "Stripe couldn't start the sign-up. Try again in a minute." }, { status: 502 });
  }
}

/** Stripe sends the artist here when their sign-up link has expired; make a fresh one. */
export async function GET() {
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.redirect(`${appUrl()}/login`);
  try {
    const url = await onboardingUrlFor(artistId);
    return NextResponse.redirect(url ?? `${appUrl()}/login`);
  } catch (err) {
    console.error("Stripe Connect onboarding refresh failed:", err);
    return NextResponse.redirect(`${appUrl()}/dashboard/settings/payments?connect=error`);
  }
}
