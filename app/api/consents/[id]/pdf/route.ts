import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { buildConsentPdf, openConsent } from "@/lib/consent";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";

export const dynamic = "force-dynamic";

/** The artist downloads one signed consent form as a PDF. Only the artist it was signed for can. */
export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const artistId = await getSessionArtistId();
  if (!artistId) return NextResponse.json({ error: "Not logged in" }, { status: 401 });

  const consent = await prisma.signedConsent.findUnique({
    where: { id: params.id },
    include: {
      artist: { select: { name: true, timeZone: true } },
      client: { select: { email: true } },
      appointment: { select: { startTime: true } },
    },
  });
  if (!consent || consent.artistId !== artistId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const timeZone = consent.artist.timeZone ?? DEFAULT_TIME_ZONE;
  const pdf = await buildConsentPdf({
    formTitle: consent.formTitle,
    artistName: consent.artist.name,
    signerName: consent.signerName,
    clientEmail: consent.client.email,
    signedAt: consent.signedAt,
    timeZone,
    ipAddress: consent.ipAddress,
    appointmentText: consent.appointment
      ? consent.appointment.startTime.toLocaleString("en-US", {
          timeZone,
          timeZoneName: "short",
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : null,
    payload: openConsent(consent.encryptedPayload),
  });

  const safeName = consent.signerName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "client";
  const date = consent.signedAt.toISOString().slice(0, 10);
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="consent-${safeName}-${date}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
