import { prisma } from "@/lib/db";
import { requestImageCounts } from "@/lib/submissionImages";
import { getSessionArtistId } from "@/lib/auth";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Card } from "../../../ui";
import ReviewActions from "./ReviewActions";
import DepositStatus from "./DepositStatus";
import DeleteSubmissionButton from "./DeleteSubmissionButton";
import { placementLabel, sizeLabel } from "@/lib/placements";
import { requestDeleteVerdict } from "@/lib/bookingStatus";

export const dynamic = "force-dynamic";

export default async function SubmissionDetailPage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  const params = await props.params;
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const submission = await prisma.submission.findUnique({
    where: { id: params.id },
    // The photos load one at a time from /api/submissions/[id]/images/[i].
    omit: { inspirationImages: true },
    include: {
      client: true,
      artist: { include: { consentForm: { select: { enabled: true } } } },
      appointment: { include: { consents: { select: { id: true, signedAt: true }, take: 1 } } },
    },
  });

  // Not found, or belongs to a different artist — same 404 either way, so
  // we don't reveal to a logged-in artist that a submission ID exists but
  // isn't theirs.
  if (!submission || submission.artistId !== artistId) return notFound();
  const photoCount = (await requestImageCounts([submission.id])).get(submission.id) ?? 0;

  // Same rule as PATCH /api/submissions/[id]: a finished consultation opens
  // the way to pricing and booking the tattoo.
  const consultationOver =
    submission.status === "BOOKED" &&
    submission.appointment?.type === "CONSULTATION" &&
    (submission.appointment.status === "COMPLETED" ||
      (submission.appointment.status === "SCHEDULED" && submission.appointment.endTime <= new Date()));

  const raw = submission.aiRawAnalysis as {
    consultationReason?: string | null;
    notesFlagged?: boolean;
    aiFailed?: boolean;
    limitsMatched?: string[] | null;
  } | null;
  const consultationReason = raw?.consultationReason;
  const notesFlagged = raw?.notesFlagged === true;
  const priceLow = submission.artistOverridePriceLow ?? submission.estimatedPriceLow;
  const priceHigh = submission.artistOverridePriceHigh ?? submission.estimatedPriceHigh;
  const hours = submission.artistOverrideHours ?? submission.estimatedHours;

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard/submissions" className="flex items-center gap-1 text-sm text-grey hover:text-ink">
        <ChevronLeft size={15} /> All submissions
      </Link>

      <h1 className="mt-4 font-display text-3xl text-ink">{submission.client.name || submission.client.email}</h1>
      <Link
        href={`/dashboard/clients/${submission.clientId}`}
        className="mt-1 inline-block text-sm text-ink-red hover:underline"
      >
        View client profile, notes &amp; history →
      </Link>
      <p className="mt-1 text-sm text-grey">
        Submitted {new Date(submission.createdAt).toLocaleString()}
      </p>

      {photoCount > 0 && (
        <div className={`mt-6 grid gap-2 ${photoCount > 1 ? "grid-cols-2" : ""}`}>
          {Array.from({ length: photoCount }, (_, i) => (
            <img key={i} src={`/api/submissions/${submission.id}/images/${i}`} className="aspect-square w-full rounded-2xl object-cover" />
          ))}
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3">
        <Field label="Placement" value={placementLabel(submission.placement)} />
        <Field label="Size" value={sizeLabel(submission.sizePreset, submission.sizeInches)} />
        <Field label="Reference freedom" value={`${submission.referenceFreedom}% artist's interpretation`} />
        <Field label="Detected style" value={submission.aiDetectedStyle ?? "—"} />
        <Field label="Complexity" value={submission.aiComplexity ? `${submission.aiComplexity}/10` : "—"} />
        <Field
          label="Confidence"
          value={submission.aiConfidence ? `${Math.round(submission.aiConfidence * 100)}%` : "—"}
        />
      </div>

      {submission.description && (
        <div className="mt-6">
          <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Client notes</p>
          <p className="mt-1 text-sm text-ink">{submission.description}</p>
        </div>
      )}

      {consultationReason && (
        <div className="mt-6">
          <p className="font-mono text-[11px] uppercase tracking-wide text-grey">
            Why a consultation was suggested
          </p>
          <p className="mt-1 text-sm text-ink">{consultationReason}</p>
        </div>
      )}

      {raw?.limitsMatched && raw.limitsMatched.length > 0 && (
        <div className="mt-6">
          <p className="font-mono text-[11px] uppercase tracking-wide text-grey">On your list of tattoos you don&apos;t take</p>
          <p className="mt-1 text-sm text-ink">The photos look like: {raw.limitsMatched.join(", ")}.</p>
        </div>
      )}

      {notesFlagged && (
        <div className="mt-6">
          <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Why it waited for you</p>
          <p className="mt-1 text-sm text-ink">
            The client&apos;s notes tried to set the price or give the estimator instructions. The estimate comes
            from the photos only, so the notes didn&apos;t change it, but check it before you approve.
          </p>
        </div>
      )}

      <Card className="mt-6">
        <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Estimate</p>
        {priceLow != null && priceHigh != null ? (
          <>
            <p className="mt-1 font-display text-2xl text-ink">
              ${priceLow.toFixed(0)}–${priceHigh.toFixed(0)}
            </p>
            {hours != null && <p className="mt-1 text-sm text-grey">{hours.toFixed(1)} hours</p>}
          </>
        ) : (
          <p className="mt-1 text-sm text-ink">
            {raw?.aiFailed
              ? "The automatic estimate couldn't be made for this request, so it has no price yet. Set the price and hours below, then approve it."
              : "No price yet. Set the price and hours below, then approve it."}
          </p>
        )}
      </Card>

      {submission.status === "BOOKED" && submission.appointment ? (
        <DepositStatus
          appointmentId={submission.appointment.id}
          type={submission.appointment.type}
          startTime={submission.appointment.startTime.toISOString()}
          endTime={submission.appointment.endTime.toISOString()}
          depositPaid={submission.appointment.depositPaid}
          paidByCard={!!submission.appointment.depositPaymentIntentId}
          depositAmount={submission.appointment.depositAmount}
          confirmationStatus={submission.appointment.confirmationStatus}
          confirmationNote={submission.appointment.confirmationNote}
          status={submission.appointment.status}
          isPast={submission.appointment.startTime <= new Date()}
        />
      ) : null}

      {submission.status === "BOOKED" && submission.appointment && submission.artist.consentForm?.enabled && (
        <p className="text-sm text-grey">
          {submission.appointment.consents.length > 0 ? (
            <>
              Consent form signed.{" "}
              <a href={`/api/consents/${submission.appointment.consents[0].id}/pdf`} className="text-ink underline">
                Download PDF
              </a>
            </>
          ) : (
            "Consent form not signed yet. The client can sign it from their appointment link."
          )}
        </p>
      )}

      {/* After a consultation, the next step is pricing the tattoo itself. */}
      {consultationOver && (
        <>
          <p className="mt-8 text-sm text-ink">
            Consultation done? Set the price and approve it, and the client gets a link to book the tattoo.
          </p>
          <ReviewActions
            submissionId={submission.id}
            currentStatus="RED_CONSULTATION_REQUIRED"
            suggestedLow={submission.estimatedPriceLow ?? 0}
            suggestedHigh={submission.estimatedPriceHigh ?? 0}
            suggestedHours={submission.estimatedHours ?? 1}
            artistOverrideHours={submission.artistOverrideHours}
            artistOverridePriceLow={submission.artistOverridePriceLow}
            artistOverridePriceHigh={submission.artistOverridePriceHigh}
            artistNotes={submission.artistNotes}
          />
        </>
      )}

      {!(submission.status === "BOOKED" && submission.appointment) && (
        <ReviewActions
          submissionId={submission.id}
          currentStatus={submission.status}
          suggestedLow={submission.estimatedPriceLow ?? 0}
          suggestedHigh={submission.estimatedPriceHigh ?? 0}
          suggestedHours={submission.estimatedHours ?? 1}
          artistOverrideHours={submission.artistOverrideHours}
          artistOverridePriceLow={submission.artistOverridePriceLow}
          artistOverridePriceHigh={submission.artistOverridePriceHigh}
          artistNotes={submission.artistNotes}
        />
      )}

      {submission.appointment && requestDeleteVerdict(submission.appointment.status) === "keep_record" ? (
        <p className="mt-6 text-xs text-grey">
          This request has a finished or no-show appointment, so it stays as your record of it.
        </p>
      ) : (
        <DeleteSubmissionButton submissionId={submission.id} />
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-mono text-[11px] uppercase tracking-wide text-grey">{label}</p>
      <p className="mt-0.5 text-sm text-ink">{value}</p>
    </div>
  );
}
