import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { ConfirmActions, ReviewForm } from "./ClientActions";
import { getOrCreateCard, getProgram } from "@/lib/loyalty";
import { cardDepositsOn, confirmDepositSession } from "@/lib/stripeConnect";
import { DepositButton } from "./DepositButton";

export const dynamic = "force-dynamic";

// The link is the client's only key to this page — keep it out of search
// engines and link previews.
export const metadata: Metadata = { title: "Your appointment", robots: { index: false, follow: false } };

export default async function ClientAppointmentPage(props: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ deposit_session?: string }>;
}) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const appt = await prisma.appointment.findUnique({
    where: { clientToken: params.token },
    include: {
      artist: { include: { consentForm: { select: { enabled: true, body: true, title: true } } } },
      review: true,
      consents: { select: { id: true }, take: 1 },
    },
  });

  if (!appt) {
    return (
      <Shell>
        <h1 className="font-display text-3xl leading-tight text-ink">We couldn't find that appointment</h1>
        <p className="mt-2 text-sm text-grey">
          This link may be out of date. Reach out to your artist directly if you think this is a mistake.
        </p>
      </Shell>
    );
  }

  // Back from Stripe's payment page: check with Stripe and mark the deposit
  // paid now, rather than waiting for Stripe's message to the server.
  const returnedSession = searchParams.deposit_session;
  let depositPaid = appt.depositPaid;
  if (
    returnedSession &&
    !appt.depositPaid &&
    returnedSession === appt.depositCheckoutSessionId &&
    appt.artist.stripeConnectAccountId
  ) {
    try {
      if (await confirmDepositSession(returnedSession, appt.artist.stripeConnectAccountId)) depositPaid = true;
    } catch (err) {
      console.error("Deposit confirmation on return failed:", err);
    }
  }

  const timeZone = appt.artist.timeZone ?? DEFAULT_TIME_ZONE;
  const when = appt.startTime.toLocaleString("en-US", {
    timeZone,
    timeZoneName: "short",
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const label = appt.type === "TATTOO" ? "Tattoo appointment" : "Consultation";
  const now = new Date();
  const isOver = appt.endTime <= now;
  const program = await getProgram(appt.artistId);
  const card = program.enabled ? await getOrCreateCard(appt.artistId, appt.clientId) : null;
  const depositDue =
    appt.type === "TATTOO" &&
    appt.status === "SCHEDULED" &&
    !isOver &&
    appt.depositAmount != null &&
    appt.depositAmount >= 1;

  return (
    <Shell>
      <p className="font-mono text-[11px] uppercase tracking-wide text-grey">
        {label} with {appt.artist.name}
      </p>
      <h1 className="mt-1 font-display text-3xl leading-tight text-ink">{when}</h1>

      <div className="mt-6">
        {appt.status === "CANCELLED" ? (
          <p className="text-sm text-ink">This appointment was cancelled.</p>
        ) : appt.status === "NO_SHOW" ? (
          <p className="text-sm text-ink">This appointment has passed.</p>
        ) : !isOver ? (
          <ConfirmActions
            token={params.token}
            artistName={appt.artist.name}
            initialStatus={appt.confirmationStatus}
          />
        ) : appt.type === "TATTOO" ? (
          appt.review ? (
            <p className="text-sm text-ink">Thanks for your review. {appt.artist.name} appreciates it!</p>
          ) : (
            <ReviewForm token={params.token} artistName={appt.artist.name} />
          )
        ) : (
          <p className="text-sm text-ink">This consultation has passed.</p>
        )}
      </div>

      {depositDue && depositPaid && (
        <p className="mt-6 rounded-2xl border border-line bg-card p-4 text-sm text-ink">
          Your ${appt.depositAmount!.toFixed(0)} deposit is paid. Thanks!
        </p>
      )}
      {depositDue && !depositPaid && cardDepositsOn(appt.artist) && (
        <div className="mt-6 rounded-2xl border border-line bg-card p-4">
          <p className="text-sm font-medium text-ink">Deposit due: ${appt.depositAmount!.toFixed(0)}</p>
          <p className="mt-0.5 mb-3 text-sm text-grey">
            Pay securely by card. It goes straight to {appt.artist.name} through Stripe.
          </p>
          <DepositButton token={params.token} amount={appt.depositAmount!} />
        </div>
      )}

      {appt.status === "SCHEDULED" &&
        !isOver &&
        appt.artist.consentForm?.enabled &&
        appt.artist.consentForm.body.trim() &&
        (appt.consents.length > 0 ? (
          <p className="mt-6 rounded-2xl border border-line bg-card p-4 text-sm text-ink">
            Your {appt.artist.consentForm.title.toLowerCase()} is signed.
          </p>
        ) : (
          <a
            href={`/c/${encodeURIComponent(params.token)}/consent`}
            className="mt-6 block rounded-2xl border border-ink-red/40 bg-card p-4 text-sm text-ink transition-colors hover:border-ink-red"
          >
            <span className="block font-medium">Sign your {appt.artist.consentForm.title.toLowerCase()}</span>
            <span className="mt-0.5 block text-grey">{appt.artist.name} asks you to sign it before your appointment.</span>
          </a>
        ))}

      {card && (
        <a
          href={`/card/${card.token}`}
          className="mt-8 block rounded-2xl border border-line bg-card p-4 text-sm text-ink transition-colors hover:border-ink-red/40"
        >
          <span className="block font-medium">Your loyalty card</span>
          <span className="mt-0.5 block text-grey">
            See your stamps and invite a friend. {program.stampsForReward} stamps: {program.reward.toLowerCase()}.
          </span>
        </a>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">{children}</div>
    </main>
  );
}
