import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { inviteState } from "@/lib/studio";
import { JoinButton } from "./JoinButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join a studio", robots: { index: false, follow: false } };

export default async function JoinStudioPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const invite = await prisma.studioInvite.findUnique({
    where: { token },
    select: { usedAt: true, expiresAt: true, studio: { select: { name: true, owner: { select: { name: true } } } } },
  });
  const state = inviteState(invite);
  const artistId = await getSessionArtistId();
  const here = `/studio/join/${token}`;

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-6 text-ink">
      <div className="w-full max-w-sm text-center">
        {state !== "ok" ? (
          <>
            <h1 className="font-display text-2xl">This invite link doesn&apos;t work</h1>
            <p className="mt-2 text-sm text-grey">
              {state === "used" ? "It has already been used." : state === "expired" ? "It has expired." : "It may have been cancelled."} Ask
              the studio owner for a new one.
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl">Join {invite!.studio.name}</h1>
            <p className="mt-2 text-sm text-grey">
              {invite!.studio.owner.name} invited you. The studio&apos;s plan covers your account, and your bookings show on
              the studio&apos;s shared calendar. Your clients, prices and booking page stay your own.
            </p>
            <div className="mt-6 flex flex-col items-center gap-3">
              {artistId ? (
                <JoinButton token={token} />
              ) : (
                <>
                  <a href={`/signup?next=${encodeURIComponent(here)}`} className="rounded-full bg-ink-red px-5 py-3 text-sm font-medium text-paper">
                    Create your artist account
                  </a>
                  <a href={`/login?next=${encodeURIComponent(here)}`} className="text-sm text-ink underline">
                    I already have an account
                  </a>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
