import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import { hasActiveSubscriptionAccess, yearlyPlanLabel } from "@/lib/stripe";
import { effectiveSubscriptionStatus, STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";
import { SubscribeButton } from "./SubscribeButton";
import { FixPaymentButton } from "./FixPaymentButton";
import { isAdminEmail } from "@/lib/adminAccess";
import { paywallKind } from "@/lib/billingState";
import { TimeZoneAutoDetect } from "./TimeZoneAutoDetect";
import DashboardNav from "./DashboardNav";
import MobileNav from "./MobileNav";
import LogoutButton from "./LogoutButton";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const artist = await prisma.artist.findUnique({ where: { id: artistId }, include: { studio: STUDIO_COVER_SELECT } });
  if (!artist) redirect("/login");

  // No active or trialing subscription — don't render any dashboard content
  // (including children, which assume a usable account), just the paywall.
  // A studio member is let in on the studio owner's plan.
  if (!hasActiveSubscriptionAccess(effectiveSubscriptionStatus(artist))) {
    const kind = paywallKind(artist);
    const yearlyLabel = kind === "fix_payment" ? null : await yearlyPlanLabel();
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-6 text-ink">
        <div className="w-full max-w-sm text-center">
          {kind === "fix_payment" ? (
            <>
              <h1 className="font-display text-2xl text-ink">Your payment didn&apos;t go through</h1>
              <p className="mt-2 text-sm text-grey">
                Your card was declined, so your dashboard is paused. Update your card to pay the open bill and
                get back in. Your plan stays the same and you won&apos;t be charged twice.
              </p>
              <div className="mt-6 flex flex-col items-center gap-3">
                <FixPaymentButton />
              </div>
            </>
          ) : (
            <>
              <h1 className="font-display text-2xl text-ink">Subscribe to continue</h1>
              <p className="mt-2 text-sm text-grey">
                {kind === "resubscribe"
                  ? "Your subscription has ended. Resubscribe to get back into your dashboard."
                  : "Start your 14-day free trial to set up your booking page and dashboard."}
              </p>
              <div className="mt-6 flex flex-col items-center gap-3">
                <SubscribeButton
                  label={kind === "resubscribe" ? "Resubscribe — $29/mo" : "Start free trial — $29/mo after"}
                />
                {yearlyLabel && (
                  <SubscribeButton
                    quiet
                    interval="year"
                    label={
                      kind === "resubscribe"
                        ? `Or pay yearly — ${yearlyLabel}`
                        : `Or pay yearly — ${yearlyLabel} after the trial`
                    }
                  />
                )}
              </div>
            </>
          )}
          <div className="mt-4 flex justify-center">
            <LogoutButton className="text-sm text-grey underline hover:text-ink" />
          </div>
        </div>
      </main>
    );
  }

  const showAdmin = isAdminEmail(artist.email);

  return (
    <div className="flex min-h-screen flex-col bg-paper md:flex-row">
      {!artist.timeZone && <TimeZoneAutoDetect />}
      <MobileNav artistName={artist.name} slug={artist.slug} showAdmin={showAdmin} />
      <aside className="hidden w-56 shrink-0 flex-col bg-ink px-4 py-6 text-paper md:flex">
        <div className="mb-8 px-2">
          <p className="font-display text-lg leading-tight">{artist.name}</p>
          <p className="font-mono text-[11px] uppercase tracking-wide text-paper/50">
            Artist dashboard
          </p>
          <a
            href={`/a/${artist.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 block text-xs text-paper/40 hover:text-paper/70"
          >
            /a/{artist.slug} ↗
          </a>
        </div>

        <DashboardNav showAdmin={showAdmin} />

        <LogoutButton />
      </aside>

      <main className="min-w-0 flex-1 overflow-auto p-4 text-ink sm:p-6 md:p-8">{children}</main>
    </div>
  );
}
