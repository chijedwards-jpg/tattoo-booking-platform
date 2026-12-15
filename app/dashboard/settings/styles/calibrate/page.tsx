import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CalibrationFlow } from "./CalibrationFlow";

export const dynamic = "force-dynamic";

export default async function CalibratePage(props: { searchParams: Promise<{ welcome?: string }> }) {
  const searchParams = await props.searchParams;
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const pricingConfig = await prisma.pricingConfig.findUnique({
    where: { artistId },
    select: { hourlyRate: true, styleMultiplierMode: true },
  });
  if (!pricingConfig) redirect("/login");

  return (
    <div className="mx-auto max-w-2xl">
      <CalibrationFlow
        hourlyRate={pricingConfig.hourlyRate}
        mode={pricingConfig.styleMultiplierMode}
        welcome={searchParams.welcome === "1"}
      />
    </div>
  );
}
