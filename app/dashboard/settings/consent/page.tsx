import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ConsentFormEditor } from "./ConsentFormEditor";

export const dynamic = "force-dynamic";

export default async function ConsentSettingsPage() {
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const form = await prisma.consentForm.findUnique({ where: { artistId } });
  const signedCount = await prisma.signedConsent.count({ where: { artistId } });

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl text-ink">Consent form</h1>
      <p className="mt-1 text-sm text-grey">
        Clients read and sign your form online before their appointment. Each signed copy is stored securely and you can
        download it as a PDF from the client&apos;s page.
      </p>
      <p className="mt-3 rounded-xl border border-line bg-card p-3 text-sm text-ink">
        Use your own wording. This site doesn&apos;t provide legal text, and rules for tattoo consent (age, ID, health
        questions, how long you keep records) differ by state. Check yours.
      </p>

      <div className="mt-6">
        <ConsentFormEditor
          initial={{
            enabled: form?.enabled ?? false,
            title: form?.title ?? "Consent form",
            body: form?.body ?? "",
            askDateOfBirth: form?.askDateOfBirth ?? true,
          }}
        />
      </div>

      <p className="mt-4 text-sm text-grey">
        {signedCount === 0 ? "No signed forms yet." : `${signedCount} signed ${signedCount === 1 ? "form" : "forms"} so far.`}
      </p>
    </div>
  );
}
