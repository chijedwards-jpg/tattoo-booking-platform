import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { sealConsent, validDateOfBirth, validSignature } from "@/lib/consent";

export const dynamic = "force-dynamic";

const Schema = z.object({
  signerName: z.string().trim().min(2).max(120),
  dateOfBirth: z.string().trim().max(10).nullable(),
  agree: z.literal(true),
  signatureDataUrl: z.string().max(450_000),
});

/** The client signs the artist's consent form from their appointment link. */
export async function POST(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  if (!checkRateLimit(`consent-sign:${getClientIp(req)}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit." }, { status: 429 });
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Type your full name, tick the box, and sign." }, { status: 400 });
  }
  const { signerName, dateOfBirth, signatureDataUrl } = parsed.data;
  if (!validSignature(signatureDataUrl)) return NextResponse.json({ error: "Please sign in the box." }, { status: 400 });

  const appt = await prisma.appointment.findUnique({
    where: { clientToken: params.token },
    select: {
      id: true,
      artistId: true,
      clientId: true,
      status: true,
      artist: { select: { consentForm: true } },
      consents: { select: { id: true }, take: 1 },
    },
  });
  if (!appt) return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
  const form = appt.artist.consentForm;
  if (!form?.enabled || !form.body.trim()) {
    return NextResponse.json({ error: "Your artist doesn't have a form to sign." }, { status: 400 });
  }
  if (appt.status === "CANCELLED") return NextResponse.json({ error: "This appointment was cancelled." }, { status: 400 });
  if (appt.consents.length > 0) return NextResponse.json({ error: "You've already signed this form." }, { status: 400 });

  if (form.askDateOfBirth && (!dateOfBirth || !validDateOfBirth(dateOfBirth))) {
    return NextResponse.json({ error: "Enter your date of birth." }, { status: 400 });
  }

  let encryptedPayload: string;
  try {
    encryptedPayload = sealConsent({
      body: form.body,
      dateOfBirth: form.askDateOfBirth ? dateOfBirth : null,
      signatureDataUrl,
    });
  } catch (err) {
    console.error("Consent encryption failed (TOKEN_ENCRYPTION_KEY?):", err);
    return NextResponse.json({ error: "Signing isn't working right now. Please tell your artist." }, { status: 500 });
  }

  await prisma.signedConsent.create({
    data: {
      artistId: appt.artistId,
      clientId: appt.clientId,
      appointmentId: appt.id,
      formTitle: form.title,
      signerName,
      encryptedPayload,
      ipAddress: getClientIp(req).slice(0, 64),
      userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    },
  });
  return NextResponse.json({ ok: true });
}
