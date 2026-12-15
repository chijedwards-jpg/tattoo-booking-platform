import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { Card } from "../../ui";
import { CloseStudioButton, InvitePanel, LeaveStudioButton, RemoveMemberButton, StartStudioForm } from "./StudioParts";

export const dynamic = "force-dynamic";

const CALENDAR_DAYS = 14;

export default async function StudioPage() {
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: {
      timeZone: true,
      studio: {
        select: {
          id: true,
          name: true,
          slug: true,
          ownerId: true,
          members: { orderBy: { name: "asc" }, select: { id: true, name: true, slug: true, email: true } },
          invites: {
            where: { usedAt: null, expiresAt: { gt: new Date() } },
            orderBy: { createdAt: "desc" },
            select: { id: true, email: true, expiresAt: true },
          },
        },
      },
    },
  });
  if (!artist) redirect("/login");
  const timeZone = artist.timeZone ?? DEFAULT_TIME_ZONE;

  if (!artist.studio) {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-3xl text-ink">Studio</h1>
        <p className="mt-1 text-sm text-grey">
          Run a shop with several artists? Start a studio and invite them. Your plan covers everyone in it, billed per
          artist, and you all share one calendar and one studio page that lists each artist's booking link.
        </p>
        <div className="mt-6">
          <StartStudioForm />
        </div>
        <p className="mt-4 text-sm text-grey">
          Joining someone else's studio? Open the invite link the owner sent you.
        </p>
      </div>
    );
  }

  const studio = artist.studio;
  const isOwner = studio.ownerId === artistId;
  const now = new Date();
  const appointments = await prisma.appointment.findMany({
    where: {
      artist: { studioId: studio.id },
      status: "SCHEDULED",
      startTime: { gte: now, lt: new Date(now.getTime() + CALENDAR_DAYS * 86_400_000) },
    },
    orderBy: { startTime: "asc" },
    take: 200,
    select: {
      id: true,
      startTime: true,
      endTime: true,
      type: true,
      artistId: true,
      artist: { select: { name: true } },
      client: { select: { name: true, email: true } },
    },
  });

  const dayKey = (d: Date) => d.toLocaleDateString("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" });
  const days = new Map<string, typeof appointments>();
  for (const a of appointments) days.set(dayKey(a.startTime), [...(days.get(dayKey(a.startTime)) ?? []), a]);
  const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" });

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-3xl text-ink">{studio.name}</h1>
      <p className="mt-1 text-sm text-grey">
        Studio page:{" "}
        <a href={`/s/${studio.slug}`} target="_blank" rel="noopener noreferrer" className="underline">
          /s/{studio.slug} ↗
        </a>
        {isOwner ? " · Your plan covers every artist here, billed per artist." : " · Your plan is covered by the studio."}
      </p>

      <h2 className="mb-2 mt-8 font-display text-xl text-ink">Artists</h2>
      <div className="space-y-2">
        {studio.members.map((m) => (
          <Card key={m.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">
                {m.name} {m.id === studio.ownerId && <span className="text-xs text-grey">(owner)</span>}
              </p>
              <p className="truncate text-xs text-grey">/a/{m.slug}</p>
            </div>
            {isOwner && m.id !== artistId && <RemoveMemberButton memberId={m.id} name={m.name} />}
          </Card>
        ))}
      </div>

      {isOwner && (
        <div className="mt-6">
          <InvitePanel invites={studio.invites.map((i) => ({ ...i, expiresAt: i.expiresAt.toISOString() }))} />
        </div>
      )}

      <h2 className="mb-2 mt-10 font-display text-xl text-ink">Shared calendar</h2>
      <p className="mb-3 text-sm text-grey">Everyone's appointments for the next {CALENDAR_DAYS} days.</p>
      {appointments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-card p-6 text-center text-sm text-grey">
          Nothing booked in the next {CALENDAR_DAYS} days.
        </div>
      ) : (
        <div className="space-y-4">
          {[...days.entries()].map(([day, list]) => (
            <div key={day}>
              <p className="font-mono text-[11px] uppercase tracking-wide text-grey">{day}</p>
              <div className="mt-1 space-y-1">
                {list.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-card px-4 py-2 text-sm">
                    <span className="text-ink">
                      {time(a.startTime)}–{time(a.endTime)} · {a.artist.name}
                    </span>
                    <span className="text-xs text-grey">
                      {a.type === "TATTOO" ? "Tattoo" : "Consultation"}
                      {/* Client names stay with their own artist and the owner. */}
                      {(isOwner || a.artistId === artistId) && ` · ${a.client.name || a.client.email}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-10">{isOwner ? <CloseStudioButton /> : <LeaveStudioButton name={studio.name} />}</div>
    </div>
  );
}
