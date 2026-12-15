import Link from "next/link";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { redirect } from "next/navigation";
import { googleCalendarEmbedUrl } from "@/lib/googleCalendar";
import { isGoogleOAuthConfigured, getValidAccessToken } from "@/lib/googleOAuth";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { CONFIRMATION_META } from "@/lib/confirmationMeta";
import { Badge } from "../../ui";
import { placementLabel } from "@/lib/placements";
import GoogleBusyBlockConnect from "./GoogleBusyBlockConnect";

export const dynamic = "force-dynamic";

const SCHEDULE_DAYS = 60;

export default async function CalendarPage(
  props: {
    searchParams: Promise<{ google?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const artistId = await getSessionArtistId();
  if (!artistId) redirect("/login");

  const artist = await prisma.artist.findUnique({
    where: { id: artistId },
    select: { timeZone: true, googleCalendarConnection: { select: { calendarId: true } } },
  });
  if (!artist) redirect("/login");

  const connection = artist.googleCalendarConnection;
  // A connection row can outlive Google's acceptance of it (access revoked,
  // or a refresh token that expired). Booking quietly carries on without
  // Google then, so this is the one place the artist can find out.
  const broken = connection != null && (await getValidAccessToken(artistId)) == null;
  const timeZone = artist.timeZone ?? DEFAULT_TIME_ZONE;

  // The app's own record of what's booked, so every artist has a schedule
  // here whether or not they use Google Calendar (and without having to make
  // their Google Calendar public, which the embed below needs).
  const now = new Date();
  const appointments = await prisma.appointment.findMany({
    where: {
      artistId,
      status: "SCHEDULED",
      endTime: { gte: now },
      startTime: { lt: new Date(now.getTime() + SCHEDULE_DAYS * 86_400_000) },
    },
    orderBy: { startTime: "asc" },
    select: {
      id: true,
      startTime: true,
      endTime: true,
      type: true,
      confirmationStatus: true,
      depositPaid: true,
      depositAmount: true,
      submissionId: true,
      clientId: true,
      client: { select: { name: true, email: true } },
      submission: { select: { placement: true, flashDesign: { select: { name: true } } } },
    },
  });

  const dayKey = (d: Date) =>
    d.toLocaleDateString("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" });
  const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" });

  const days: { label: string; items: typeof appointments }[] = [];
  for (const a of appointments) {
    const label = dayKey(a.startTime);
    const last = days[days.length - 1];
    if (last && last.label === label) last.items.push(a);
    else days.push({ label, items: [a] });
  }

  return (
    <div>
      <h1 className="font-display text-3xl text-ink">Calendar</h1>
      <p className="mt-1 text-sm text-grey">
        Everything booked through your page. Connect Google Calendar to keep your busy times off the
        slots clients see and to get each booking added there automatically.
      </p>

      {searchParams.google === "connected" && (
        <p className="mt-4 rounded-xl border border-pine/40 bg-pine/10 px-4 py-3 text-sm text-ink">
          Google Calendar connected — new bookings will be pushed there, and busy times
          will be kept off your bookable slots.
        </p>
      )}
      {searchParams.google === "error" && (
        <p className="mt-4 rounded-xl border border-ink-red/40 bg-ink-red/10 px-4 py-3 text-sm text-ink">
          Couldn't connect your Google Calendar. Please try again.
        </p>
      )}

      <div className="mt-6">
        <GoogleBusyBlockConnect
          connected={Boolean(connection)}
          configured={isGoogleOAuthConfigured()}
          broken={broken}
        />
      </div>

      <h2 className="mb-3 mt-8 font-display text-xl text-ink">Your schedule</h2>
      {days.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-card p-6 text-center text-sm text-grey">
          Nothing booked in the next {SCHEDULE_DAYS} days.
        </div>
      ) : (
        <div className="space-y-6">
          {days.map((day) => (
            <div key={day.label}>
              <p className="mb-2 font-mono text-[11px] uppercase tracking-wide text-grey">{day.label}</p>
              <div className="space-y-2">
                {day.items.map((a) => {
                  const what =
                    a.type === "CONSULTATION"
                      ? "Consultation"
                      : a.submission?.flashDesign
                        ? `Flash: ${a.submission.flashDesign.name}`
                        : "Tattoo";
                  return (
                    <Link
                      key={a.id}
                      href={
                        a.submissionId
                          ? `/dashboard/submissions/${a.submissionId}`
                          : `/dashboard/clients/${a.clientId}`
                      }
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-card px-4 py-3 text-sm transition-colors hover:border-ink-red/40"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-ink">
                          {time(a.startTime)}–{time(a.endTime)} · {a.client.name || a.client.email}
                        </p>
                        <p className="text-xs text-grey">
                          {what}
                          {a.submission?.placement ? ` · ${placementLabel(a.submission.placement)}` : ""}
                          {a.type === "TATTOO" && a.depositAmount
                            ? ` · deposit ${a.depositPaid ? "received" : "pending"}`
                            : ""}
                        </p>
                      </div>
                      <Badge tone={CONFIRMATION_META[a.confirmationStatus].tone}>
                        {CONFIRMATION_META[a.confirmationStatus].label}
                      </Badge>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {connection && (
        <details className="mt-8 rounded-2xl border border-line bg-card p-4">
          <summary className="cursor-pointer text-sm text-ink">Show my Google Calendar here</summary>
          <p className="mt-3 text-xs text-grey">
            Google only shows this preview for a calendar that's shared publicly (Google Calendar:
            Settings → your calendar → Access permissions). That makes your events visible to anyone
            with the link, so it's optional — your schedule above works without it.
          </p>
          <iframe
            src={googleCalendarEmbedUrl(connection.calendarId)}
            title="Your Google Calendar"
            className="mt-4 h-[700px] w-full rounded-xl border border-line bg-card"
            // Not sandboxed: Google Calendar's embed needs same-origin to
            // render, and the ID comes from the OAuth connection (resolved
            // from Google itself), never from user-supplied input.
            referrerPolicy="no-referrer-when-downgrade"
          />
        </details>
      )}
    </div>
  );
}
