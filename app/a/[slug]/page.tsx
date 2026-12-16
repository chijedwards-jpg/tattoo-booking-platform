import { prisma } from "@/lib/db";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import IntakeFlow from "./IntakeFlow";
import { isFlashBookable } from "@/lib/flash";
import { acceptsClientBookings, STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";
import NotTakingBookings from "./NotTakingBookings";
import RememberInvite from "./RememberInvite";
import { isInviteCode } from "@/lib/loyalty";

export const dynamic = "force-dynamic";

// Each artist's page needs its own tab title/share preview — the root
// layout's metadata now describes the platform itself (see app/page.tsx),
// not any individual artist's booking page.
export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const artist = await prisma.artist.findUnique({
    where: { slug: params.slug },
    select: { name: true },
  });
  if (!artist) return {};
  return {
    title: `Book with ${artist.name}`,
    description: `Start your tattoo request with ${artist.name}.`,
  };
}

export default async function ArtistIntakePage(
  props: {
    params: Promise<{ slug: string }>;
    searchParams: Promise<{ invite?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const invite = isInviteCode(searchParams.invite) ? searchParams.invite : null;
  const artist = await prisma.artist.findUnique({
    where: { slug: params.slug },
    include: {
      pricingConfig: true,
      bookingRules: true,
      studio: STUDIO_COVER_SELECT,
      portfolioImages: { orderBy: { createdAt: "desc" }, select: { id: true } },
      flashDesigns: {
        where: { active: true },
        select: { oneOff: true, claimedAt: true, active: true },
      },
      reviews: {
        where: { showOnPage: true },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, rating: true, comment: true, client: { select: { name: true } } },
      },
    },
  });

  // Not fully configured (no pricing/booking rules) means submissions would
  // fail anyway — same as /api/submissions' own check — so treat it as not
  // found rather than showing a form that can't actually be submitted.
  if (!artist || !artist.pricingConfig || !artist.bookingRules) {
    notFound();
  }

  if (!acceptsClientBookings(artist)) {
    return <NotTakingBookings artistName={artist.name} />;
  }

  return (
    <>
      {invite && <RememberInvite code={invite} />}
      <IntakeFlow
        artistSlug={artist.slug}
        artistName={artist.name}
        artistBio={artist.bio}
        portfolioImages={artist.portfolioImages.map((i) => `/api/public/portfolio/${i.id}/image`)}
        hasFlash={artist.flashDesigns.some(isFlashBookable)}
        reviews={artist.reviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          comment: r.comment,
          // First name only — a public page shouldn't carry a client's full name.
          name: r.client.name?.trim().split(/\s+/)[0] || null,
        }))}
      />
    </>
  );
}
