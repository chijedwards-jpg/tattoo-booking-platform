import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import {
  cardDepositsOn,
  createDepositCheckout,
  refreshConnectStatus,
  settleEarlierDepositSession,
} from "@/lib/stripeConnect";

export const dynamic = "force-dynamic";

/** The client's "Pay deposit by card" button on their appointment page. */
export async function POST(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  if (!checkRateLimit(`deposit-checkout:${getClientIp(req)}`, 15, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit." }, { status: 429 });
  }

  const appt = await prisma.appointment.findUnique({
    where: { clientToken: params.token },
    include: { artist: true, client: { select: { email: true } } },
  });
  if (!appt) return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
  if (appt.depositPaid) return NextResponse.json({ error: "Your deposit is already paid." }, { status: 400 });
  if (appt.status !== "SCHEDULED" || appt.type !== "TATTOO" || appt.endTime <= new Date()) {
    return NextResponse.json({ error: "This appointment can't take a deposit." }, { status: 400 });
  }
  if (!appt.depositAmount || appt.depositAmount < 1) {
    return NextResponse.json({ error: "There's no deposit due for this appointment." }, { status: 400 });
  }
  if (!cardDepositsOn(appt.artist)) {
    return NextResponse.json({ error: "Your artist isn't taking card deposits." }, { status: 400 });
  }

  const accountId = appt.artist.stripeConnectAccountId!;
  try {
    // Re-check with Stripe that the artist's account can still take payments.
    const active = await refreshConnectStatus(appt.artistId, accountId);
    if (!active) return NextResponse.json({ error: "Your artist isn't taking card deposits right now." }, { status: 400 });

    // A page started earlier for this deposit: if it was paid, say so; if
    // it's still open, close it so the client can't pay in two tabs.
    if (appt.depositCheckoutSessionId) {
      const earlier = await settleEarlierDepositSession(appt.depositCheckoutSessionId, accountId, appt.id);
      if (earlier === "paid") return NextResponse.json({ error: "Your deposit is already paid." }, { status: 400 });
    }

    const whenText = appt.startTime.toLocaleString("en-US", {
      timeZone: appt.artist.timeZone ?? DEFAULT_TIME_ZONE,
      timeZoneName: "short",
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const session = await createDepositCheckout({
      accountId,
      appointmentId: appt.id,
      clientToken: params.token,
      amountDollars: appt.depositAmount,
      artistName: appt.artist.name,
      whenText,
      clientEmail: appt.client.email,
    });
    await prisma.appointment.update({ where: { id: appt.id }, data: { depositCheckoutSessionId: session.id } });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("Deposit checkout failed:", err);
    return NextResponse.json({ error: "Card payment isn't working right now. Try again in a minute." }, { status: 502 });
  }
}
