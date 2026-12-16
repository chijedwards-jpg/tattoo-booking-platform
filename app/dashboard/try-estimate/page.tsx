import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TryEstimateFlow } from "./TryEstimateFlow";

export const dynamic = "force-dynamic";

export default async function TryEstimatePage() {
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl text-ink">Try an estimate</h1>
      <p className="mt-1 text-sm text-grey">
        Add any tattoo photo and see exactly what a client would be quoted with your settings right now. Nothing is
        saved and no one is contacted, so try as many as you like.
      </p>
      <div className="mt-6">
        <TryEstimateFlow />
      </div>
    </div>
  );
}
