import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { acceptsClientBookings } from "@/lib/subscriptionAccess";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  return prisma.studio.findUnique({
    where: { slug },
    select: {
      name: true,
      owner: { select: { stripeSubscriptionStatus: true } },
      members: {
        orderBy: { name: "asc" },
        select: { name: true, slug: true, bio: true, location: true, stripeSubscriptionStatus: true },
      },
    },
  });
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const studio = await load((await props.params).slug);
  return { title: studio ? `${studio.name}: book a tattoo` : "Studio not found" };
}

/** The studio's public page: every artist in it, each with their booking link. */
export default async function StudioPublicPage(props: { params: Promise<{ slug: string }> }) {
  const studio = await load((await props.params).slug);
  if (!studio) notFound();

  const artists = studio.members.filter((m) => acceptsClientBookings({ ...m, studio: { owner: studio.owner } }));

  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="mx-auto max-w-xl px-5 py-10">
        <p className="font-mono text-[11px] uppercase tracking-wide text-grey">Tattoo studio</p>
        <h1 className="mt-1 font-display text-4xl leading-tight">{studio.name}</h1>
        <p className="mt-2 text-sm text-grey">Pick an artist to get an instant price and book.</p>
        <div className="mt-8 space-y-3">
          {artists.length === 0 && <p className="text-sm text-grey">No artists are taking bookings online right now.</p>}
          {artists.map((a) => (
            <a
              key={a.slug}
              href={`/a/${a.slug}`}
              className="block rounded-2xl border border-line bg-card p-5 transition-colors hover:border-ink-red/40"
            >
              <p className="font-display text-xl text-ink">{a.name}</p>
              {a.location && <p className="text-xs text-grey">{a.location}</p>}
              {a.bio && <p className="mt-2 line-clamp-3 text-sm text-grey">{a.bio}</p>}
              <p className="mt-3 text-sm text-ink-red">Get a price and book →</p>
            </a>
          ))}
        </div>
      </div>
    </main>
  );
}
