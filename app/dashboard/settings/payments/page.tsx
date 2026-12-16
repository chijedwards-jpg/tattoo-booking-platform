import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Badge } from "../../../ui";
import { refreshConnectStatus } from "@/lib/stripeConnect";
import { CardDepositsToggle, ConnectStripeButton } from "./PaymentsParts";

export const dynamic = "force-dynamic";

export default async function PaymentsPage(props: { searchParams: Promise<{ connect?: string }> }) {
  const searchParams = await props.searchParams;
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { stripeConnectAccountId: true, stripeConnectChargesEnabled: true, cardDepositsEnabled: true },
  });
  if (!artist) redirect("/login");

  // Check with Stripe each visit, so a finished (or newly blocked) account shows right.
  let active = artist.stripeConnectChargesEnabled;
  if (artist.stripeConnectAccountId && process.env.STRIPE_SECRET_KEY) {
    try {
      active = await refreshConnectStatus(artistId, artist.stripeConnectAccountId);
    } catch (err) {
      console.error("Stripe Connect status check failed:", err);
    }
  }

  const feePercent = Math.min(Math.max(Number(process.env.PLATFORM_DEPOSIT_FEE_PERCENT ?? 0) || 0, 0), 20);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl text-ink">Card deposits</h1>
      <p className="mt-1 text-sm text-grey">
        Take deposits by card, paid straight into your own Stripe account. This is optional: you can keep taking cash or
        Venmo and marking deposits received yourself.
      </p>

      {searchParams.connect === "error" && (
        <p className="mt-4 text-sm text-ink-red">Stripe couldn&apos;t open just now. Try again in a minute.</p>
      )}

      <div className="mt-6 rounded-2xl border border-line bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-ink">Your Stripe account</p>
          {active ? (
            <Badge tone="green">Ready for card payments</Badge>
          ) : artist.stripeConnectAccountId ? (
            <Badge tone="yellow">Sign-up not finished</Badge>
          ) : (
            <Badge tone="neutral">Not connected</Badge>
          )}
        </div>

        {!active && (
          <>
            <p className="mt-2 text-sm text-grey">
              Stripe will ask for your name, business details, and the bank account your money goes to. It takes about 5
              minutes. If you already use Stripe, you can sign in to it there.
            </p>
            <div className="mt-4">
              <ConnectStripeButton label={artist.stripeConnectAccountId ? "Finish Stripe sign-up" : "Connect Stripe"} />
            </div>
          </>
        )}
        {active && (
          <p className="mt-2 text-sm text-grey">
            See your payments, refunds and payouts at{" "}
            <a href="https://dashboard.stripe.com" target="_blank" rel="noreferrer" className="text-ink underline">
              dashboard.stripe.com
            </a>
            .
          </p>
        )}
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-card p-5">
        <CardDepositsToggle initial={artist.cardDepositsEnabled} canTurnOn={active} />
      </div>

      <div className="mt-6 space-y-2 text-sm text-grey">
        <p className="font-medium text-ink">Good to know</p>
        <p>You&apos;re the seller. Stripe takes its standard card fee from each deposit, and the rest is paid out to your bank.</p>
        {feePercent > 0 && <p>Tattoo Booking Platform keeps {feePercent}% of each card deposit.</p>}
        <p>
          Refunds and chargebacks come out of your Stripe balance. Issue refunds from your Stripe dashboard. Stripe handles
          disputes with the client&apos;s bank.
        </p>
      </div>
    </div>
  );
}
