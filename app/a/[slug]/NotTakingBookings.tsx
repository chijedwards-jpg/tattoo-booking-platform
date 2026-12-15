import { NOT_TAKING_BOOKINGS_MESSAGE } from "@/lib/subscriptionAccess";

/** Shown in place of an artist's booking page while their subscription isn't active. */
export default function NotTakingBookings({ artistName }: { artistName: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-6 text-ink">
      <div className="w-full max-w-sm text-center">
        <h1 className="font-display text-3xl text-ink">{artistName}</h1>
        <p className="mt-3 text-sm text-grey">{NOT_TAKING_BOOKINGS_MESSAGE}</p>
      </div>
    </main>
  );
}
