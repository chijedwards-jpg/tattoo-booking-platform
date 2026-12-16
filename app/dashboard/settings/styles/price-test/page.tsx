import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PriceTestFlow } from "./PriceTestFlow";

export const dynamic = "force-dynamic";

export default async function PriceTestPage() {
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const [pricingConfig, lastRun, rules] = await Promise.all([
    prisma.pricingConfig.findUnique({ where: { artistId }, select: { hourlyRate: true } }),
    prisma.priceTestRun.findFirst({ where: { artistId, applied: true }, orderBy: { createdAt: "desc" } }),
    prisma.bookingRules.findUnique({ where: { artistId }, select: { requireApprovalForAll: true } }),
  ]);
  if (!pricingConfig) redirect("/login");

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl text-ink">Test your prices</h1>
      <p className="mt-1 text-sm text-grey">
        Add 5 to 10 tattoos you've already done, with what you charged. The site prices each one the way a client
        would see it, shows you how close it got, and adjusts your style settings to match how you really price. To
        check a single photo anytime, use{" "}
        <Link href="/dashboard/try-estimate" className="underline">
          Try an estimate
        </Link>
        .
      </p>
      {lastRun && (
        <p className="mt-3 rounded-xl border border-line bg-card px-4 py-3 text-sm text-ink">
          Last test, {lastRun.createdAt.toLocaleDateString("en-US", { month: "long", day: "numeric" })}: estimates were{" "}
          {Math.round(lastRun.avgOffBefore * 100)}% off on average before adjusting and {Math.round(lastRun.avgOffAfter * 100)}%
          off after, on {lastRun.sampleCount} tattoos.
        </p>
      )}
      <div className="mt-6">
        <PriceTestFlow hourlyRate={pricingConfig.hourlyRate} approvalOn={rules?.requireApprovalForAll ?? false} />
      </div>
    </div>
  );
}
