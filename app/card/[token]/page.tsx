import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { cardStatus, getProgram, inviteLink } from "@/lib/loyalty";
import { Stamps } from "../../Stamps";
import { CardShare } from "./CardShare";

export const dynamic = "force-dynamic";

// The link is the client's only key to their card — keep it out of search
// engines and link previews.
export const metadata: Metadata = { title: "Your loyalty card", robots: { index: false, follow: false } };

export default async function LoyaltyCardPage(props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const card = await prisma.loyaltyCard.findUnique({
    where: { token: params.token },
    include: { artist: { select: { id: true, name: true, slug: true } }, client: { select: { name: true } } },
  });

  if (!card) {
    return (
      <Shell>
        <h1 className="font-display text-3xl leading-tight text-ink">We couldn't find that card</h1>
        <p className="mt-2 text-sm text-grey">This link may be out of date. Ask your artist for a new one.</p>
      </Shell>
    );
  }

  const program = await getProgram(card.artistId);
  if (!program.enabled) {
    return (
      <Shell>
        <p className="font-mono text-[11px] uppercase tracking-wide text-grey">{card.artist.name}</p>
        <h1 className="mt-1 font-display text-3xl leading-tight text-ink">This loyalty card isn't running right now</h1>
        <p className="mt-2 text-sm text-grey">Your visits still count with {card.artist.name}. Check back later.</p>
        <BookLink slug={card.artist.slug} />
      </Shell>
    );
  }

  const status = await cardStatus(card, program);
  const firstName = card.client.name?.trim().split(/\s+/)[0];
  const friendsDone = status.friends.filter((f) => f.tattooDone).length;
  const friendsWaiting = status.friends.length - friendsDone;

  return (
    <Shell>
      <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Loyalty card · {card.artist.name}</p>
      <h1 className="mt-1 font-display text-3xl leading-tight text-ink">
        {status.rewardsReady > 0
          ? "Your reward is ready"
          : `${status.toGo} more ${status.toGo === 1 ? "stamp" : "stamps"} to go${firstName ? `, ${firstName}` : ""}`}
      </h1>

      <div className="mt-6 rounded-2xl border border-line bg-card p-5">
        <Stamps size="lg" filled={status.filled} total={status.perReward} />
        <p className="mt-4 text-sm text-ink">
          {status.perReward} stamps: <span className="font-medium">{program.reward}</span>
        </p>
        <p className="mt-1 text-xs text-grey">
          {status.rewardsReady > 0
            ? `Show this card at your next appointment and ${card.artist.name} will take care of it.`
            : program.friendStamps
              ? "You get a stamp for every finished tattoo and for every friend who gets tattooed through your link."
              : "You get a stamp for every finished tattoo."}
        </p>
      </div>

      {program.friendStamps && (
        <div className="mt-6">
          <p className="text-sm font-medium text-ink">Invite a friend</p>
          <p className="mt-0.5 text-sm text-grey">
            When a friend books through your link and gets their tattoo, you earn a stamp.
          </p>
          <div className="mt-3">
            <CardShare inviteUrl={inviteLink(card.artist.slug, card.inviteCode)} artistName={card.artist.name} />
          </div>
          {status.friends.length > 0 && (
            <p className="mt-2 text-xs text-grey">
              {friendsDone > 0 && `${friendsDone} ${friendsDone === 1 ? "friend has" : "friends have"} earned you a stamp. `}
              {friendsWaiting > 0 && `${friendsWaiting} ${friendsWaiting === 1 ? "friend is" : "friends are"} booked in but not tattooed yet.`}
            </p>
          )}
        </div>
      )}

      <BookLink slug={card.artist.slug} />
    </Shell>
  );
}

function BookLink({ slug }: { slug: string }) {
  return (
    <Link
      href={`/a/${slug}`}
      className="mt-6 inline-flex w-full items-center justify-center rounded-full bg-ink-red px-5 py-3 text-sm font-medium text-paper hover:opacity-90"
    >
      Book your next piece
    </Link>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">{children}</div>
    </main>
  );
}
