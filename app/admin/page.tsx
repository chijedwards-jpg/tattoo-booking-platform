import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { missingSetup, planKind, type PlanKind } from "@/lib/adminAccess";
import { STUDIO_COVER_SELECT } from "@/lib/subscriptionAccess";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { Badge, StatCard, type BadgeTone } from "../ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

const DEMO_SLUG = "demo-artist";
const DAY_MS = 24 * 60 * 60 * 1000;

const PLAN_META: Record<PlanKind, { label: string; tone: BadgeTone }> = {
  paying: { label: "Paying", tone: "green" },
  trial: { label: "Free trial", tone: "yellow" },
  studio: { label: "Studio plan", tone: "green" },
  payment_problem: { label: "Payment problem", tone: "red" },
  ended: { label: "Canceled", tone: "neutral" },
  none: { label: "No plan", tone: "neutral" },
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "trial", label: "Free trial" },
  { key: "paying", label: "Paying" },
  { key: "studio", label: "Studio plan" },
  { key: "payment_problem", label: "Payment problem" },
  { key: "ended", label: "Canceled" },
  { key: "setup", label: "Setup not finished" },
] as const;

/**
 * The platform owner's view of every artist. View-only, and counts only:
 * it never loads a client's name, contact details, photos, notes or forms.
 */
export default async function AdminPage(props: { searchParams: Promise<{ show?: string | string[] }> }) {
  const admin = await requireAdmin();
  const { show } = await props.searchParams;
  const filter = FILTERS.find((f) => f.key === show)?.key ?? "all";

  const since = new Date(Date.now() - 30 * DAY_MS);
  const booked = { status: { not: "CANCELLED" as const } };

  const [artists, requests, recentRequests, bookings, recentBookings] = await Promise.all([
    prisma.artist.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        slug: true,
        createdAt: true,
        stripeSubscriptionId: true,
        stripeSubscriptionStatus: true,
        studio: STUDIO_COVER_SELECT,
        availability: {
          where: { type: "TATTOO", isBlocked: false, dayOfWeek: { not: null } },
          select: { id: true },
          take: 1,
        },
      },
    }),
    prisma.submission.groupBy({ by: ["artistId"], _count: { _all: true }, _max: { createdAt: true } }),
    prisma.submission.groupBy({ by: ["artistId"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.appointment.groupBy({ by: ["artistId"], where: booked, _count: { _all: true }, _max: { createdAt: true } }),
    prisma.appointment.groupBy({
      by: ["artistId"],
      where: { ...booked, createdAt: { gte: since } },
      _count: { _all: true },
    }),
  ]);

  const requestsBy = new Map(requests.map((r) => [r.artistId, r]));
  const bookingsBy = new Map(bookings.map((b) => [b.artistId, b]));

  const rows = artists.map((a) => {
    const plan = planKind(a);
    const r = requestsBy.get(a.id);
    const b = bookingsBy.get(a.id);
    const last = Math.max(r?._max.createdAt?.getTime() ?? 0, b?._max.createdAt?.getTime() ?? 0);
    return {
      id: a.id,
      name: a.name,
      email: a.email,
      slug: a.slug,
      joined: a.createdAt,
      isDemo: a.slug === DEMO_SLUG,
      plan,
      missing: missingSetup(plan, a.availability.length > 0),
      requests: r?._count._all ?? 0,
      bookings: b?._count._all ?? 0,
      lastActivity: last ? new Date(last) : null,
    };
  });

  // The demo artist is listed, but left out of every total.
  const real = rows.filter((r) => !r.isDemo);
  const realIds = new Set(real.map((r) => r.id));
  const sum = (groups: { artistId: string; _count: { _all: number } }[]) =>
    groups.reduce((n, g) => (realIds.has(g.artistId) ? n + g._count._all : n), 0);
  const countPlan = (plan: PlanKind) => real.filter((r) => r.plan === plan).length;

  const matches = (r: (typeof rows)[number], key: (typeof FILTERS)[number]["key"]) =>
    key === "all" || (!r.isDemo && (key === "setup" ? r.missing.length > 0 : r.plan === key));
  const visible = rows.filter((r) => matches(r, filter));

  const timeZone = admin.timeZone ?? DEFAULT_TIME_ZONE;
  const day = (d: Date) =>
    d.toLocaleDateString("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" });

  return (
    <main className="min-h-screen bg-paper px-4 py-6 text-ink sm:px-6 md:px-8 md:py-10">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="font-display text-3xl text-ink">Admin</h1>
          <Link href="/dashboard" className="text-sm text-grey underline hover:text-ink">
            Back to my dashboard
          </Link>
        </div>
        <p className="mt-1 text-sm text-grey">
          Every artist on the platform. View only. The demo artist isn&apos;t counted in the totals.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatCard
            label="Artists"
            value={real.length}
            sub={`${real.filter((r) => r.joined >= since).length} joined in the last 30 days`}
          />
          <StatCard
            label="Paying"
            value={countPlan("paying")}
            sub={countPlan("studio") ? `Plus ${countPlan("studio")} on a studio plan` : undefined}
          />
          <StatCard label="Free trial" value={countPlan("trial")} />
          <StatCard label="Payment problem" value={countPlan("payment_problem")} sub={`${countPlan("ended")} canceled`} />
          <StatCard label="Requests" value={sum(recentRequests)} sub={`Last 30 days. ${sum(requests)} all time`} />
          <StatCard label="Bookings" value={sum(recentBookings)} sub={`Last 30 days. ${sum(bookings)} all time`} />
        </div>

        <nav aria-label="Filter artists" className="mt-8 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={f.key === "all" ? "/admin" : `/admin?show=${f.key}`}
              aria-current={f.key === filter ? "page" : undefined}
              className={`rounded-full border px-3 py-2 text-sm transition-colors ${
                f.key === filter ? "border-ink bg-ink text-paper" : "border-line text-ink hover:border-ink/40"
              }`}
            >
              {f.label} <span className="opacity-60">{rows.filter((r) => matches(r, f.key)).length}</span>
            </Link>
          ))}
        </nav>

        <div className="mt-4 flex flex-col gap-2">
          {visible.length === 0 && (
            <div className="rounded-2xl border border-dashed border-line bg-card p-8 text-center text-sm text-grey">
              No artists here right now.
            </div>
          )}
          {visible.map((r) => (
            <div
              key={r.id}
              className="grid gap-x-6 gap-y-3 rounded-xl border border-line bg-card p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,2fr)] md:items-center"
            >
              <div className="min-w-0">
                <a
                  href={`/a/${r.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block truncate text-sm font-medium text-ink hover:underline"
                >
                  {r.name} ↗
                </a>
                <p className="mt-1 truncate text-xs text-grey">{r.email}</p>
                <p className="mt-1 text-xs text-grey">Joined {day(r.joined)}</p>
              </div>
              <div className="flex flex-col items-start gap-1.5">
                {r.isDemo ? (
                  <Badge tone="neutral">Demo</Badge>
                ) : (
                  <Badge tone={PLAN_META[r.plan].tone}>{PLAN_META[r.plan].label}</Badge>
                )}
                {!r.isDemo && r.missing.length > 0 && (
                  <p className="text-xs text-ochre">Still to do: {r.missing.join(", ").toLowerCase()}</p>
                )}
              </div>
              <dl className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-grey">Requests</dt>
                  <dd className="mt-0.5">{r.requests}</dd>
                </div>
                <div>
                  <dt className="text-xs text-grey">Bookings</dt>
                  <dd className="mt-0.5">{r.bookings}</dd>
                </div>
                <div>
                  <dt className="text-xs text-grey">Last activity</dt>
                  <dd className="mt-0.5">{r.lastActivity ? day(r.lastActivity) : "None yet"}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
