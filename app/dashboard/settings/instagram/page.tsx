import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import { appUrl } from "@/lib/reminders";
import { CopyBlock } from "./CopyBlock";

export const dynamic = "force-dynamic";

/**
 * Most requests still start in Instagram DMs. This gives the artist a
 * ready-made reply and their booking link to paste into Instagram's own
 * saved replies and automatic replies. Replying from this site for them
 * would need Meta's approval, so that's a later step.
 */
export default async function InstagramPage() {
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const artist = await prisma.artist.findUnique({ where: { id: artistId }, select: { name: true, slug: true } });
  if (!artist) redirect("/login");

  const link = `${appUrl()}/a/${artist.slug}`;
  const firstName = artist.name.split(" ")[0];

  const autoReply = `Hey, thanks for reaching out! For a price and to book, send your idea through my booking page. Upload a reference photo and you'll get an estimate right away, and simple pieces can book a time on the spot: ${link}`;
  const savedReply = `Thanks! The fastest way to get a price is my booking page. Add a photo of your idea and you'll see an estimate in about a minute: ${link}`;
  const bio = `Instant tattoo quotes and booking ↓\n${link}`;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl text-ink">Instagram replies</h1>
      <p className="mt-1 text-sm text-grey">
        Most clients message you on Instagram first. Paste these into Instagram so every new message gets your booking
        link straight away, {firstName}. Edit the wording to sound like you before you copy it.
      </p>

      <div className="mt-6 space-y-6">
        <CopyBlock
          title="Automatic reply to new messages"
          hint="Instagram business and creator accounts can send an automatic reply to people messaging you for the first time. Find it under your business or creator tools in Instagram's settings."
          initial={autoReply}
        />
        <CopyBlock
          title="Saved reply"
          hint="For answering by hand. Save it as a quick reply in Instagram so you can drop it into any chat with a couple of taps."
          initial={savedReply}
        />
        <CopyBlock title="Link for your bio" hint="Put your booking link in your Instagram bio, so people can book without messaging at all." initial={bio} />
      </div>

      <p className="mt-8 text-sm text-grey">
        Replying for you inside Instagram, with the price right in the chat, needs Meta to approve this site first. That&apos;s
        planned for later.
      </p>
    </div>
  );
}
