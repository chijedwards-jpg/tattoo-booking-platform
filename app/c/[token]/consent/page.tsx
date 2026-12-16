import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { SignForm } from "./SignForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Consent form", robots: { index: false, follow: false } };

export default async function ConsentSignPage(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const appt = await prisma.appointment.findUnique({
    where: { clientToken: params.token },
    select: {
      status: true,
      artist: { select: { name: true, consentForm: true } },
      consents: { select: { signedAt: true }, take: 1 },
    },
  });
  const form = appt?.artist.consentForm;

  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="mx-auto max-w-xl px-5 py-8">
        <a href={`/c/${encodeURIComponent(params.token)}`} className="text-sm text-grey hover:text-ink">
          ← Back to your appointment
        </a>
        {!appt || !form?.enabled || !form.body.trim() ? (
          <p className="mt-6 text-sm text-ink">There&apos;s no form to sign for this appointment.</p>
        ) : appt.consents.length > 0 ? (
          <>
            <h1 className="mt-4 font-display text-3xl text-ink">{form.title}</h1>
            <p className="mt-4 text-sm text-ink">You&apos;ve signed this form. {appt.artist.name} has a copy. Thanks!</p>
          </>
        ) : appt.status === "CANCELLED" ? (
          <p className="mt-6 text-sm text-ink">This appointment was cancelled.</p>
        ) : (
          <>
            <p className="mt-4 font-mono text-[11px] uppercase tracking-wide text-grey">From {appt.artist.name}</p>
            <h1 className="mt-1 font-display text-3xl text-ink">{form.title}</h1>
            <div className="mt-4 max-h-[50vh] overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-card p-4 text-sm text-ink">
              {form.body}
            </div>
            <SignForm token={params.token} askDateOfBirth={form.askDateOfBirth} />
            <p className="mt-4 text-xs text-grey">
              Your signed form is stored securely and only {appt.artist.name} can open it.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
