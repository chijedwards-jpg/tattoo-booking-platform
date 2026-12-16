import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { isFlashBookable } from "@/lib/flash";
import { acceptsClientBookings, STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";
import { FlashBooking } from "./FlashBooking";
import { releaseExpiredFlashHolds } from "@/lib/flashHolds";

export const dynamic = "force-dynamic";

async function loadDesign(id: string, slug: string) {
  const design = await prisma.flashDesign.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      price: true,
      durationMins: true,
      oneOff: true,
      active: true,
      claimedAt: true,
      artist: { select: { slug: true, name: true, stripeSubscriptionStatus: true, studio: STUDIO_COVER_SELECT } },
    },
  });
  return design && design.artist.slug === slug ? design : null;
}

export async function generateMetadata(
  props: {
    params: Promise<{ slug: string; id: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;
  const design = await loadDesign(params.id, params.slug);
  return design ? { title: `${design.name} by ${design.artist.name}` } : {};
}

export default async function FlashDesignPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const params = await props.params;
  const owner = await prisma.flashDesign.findUnique({ where: { id: params.id }, select: { artistId: true } });
  if (owner) await releaseExpiredFlashHolds({ artistId: owner.artistId });
  const design = await loadDesign(params.id, params.slug);
  if (!design) notFound();

  return (
    <FlashBooking
      artistSlug={params.slug}
      artistName={design.artist.name}
      design={{
        id: design.id,
        name: design.name,
        price: design.price,
        durationMins: design.durationMins,
        oneOff: design.oneOff,
      }}
      available={isFlashBookable(design) && acceptsClientBookings(design.artist)}
    />
  );
}
