export const metadata = { title: "Privacy Policy" };

const EFFECTIVE_DATE = "December 15, 2026";
const CONTACT_EMAIL = "chijedwards@gmail.com";

export default function PrivacyPage() {
  return (
    <main className="bg-paper text-ink">
      <div className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="font-display text-4xl text-ink">Privacy Policy</h1>
        <p className="mt-2 text-sm text-grey">Effective {EFFECTIVE_DATE}</p>

        <div className="mt-10 space-y-8 text-sm leading-relaxed text-ink">
          <section>
            <p>
              This Privacy Policy explains what information Tattoo Booking Platform (the
              "Platform," "we," "us") collects, how we use it, and who we share it with. It
              applies to both Artists who run a dashboard on the Platform and clients who submit
              a tattoo request through an Artist's booking page.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">1. Information we collect</h2>
            <p className="mt-2 font-medium">From Artists:</p>
            <p className="mt-1">
              Name, email, password (stored as a one-way hash, never in plain text), booking page
              URL, bio, location, pricing and booking-rule settings, a mobile number if you add one
              for booking alerts, and — if you choose to
              connect them — your Google Calendar OAuth tokens (encrypted at rest) and Stripe
              billing information.
            </p>
            <p className="mt-3 font-medium">From clients submitting a tattoo request:</p>
            <p className="mt-1">
              Name, email address, mobile number (if you give one), whether you agreed to text
              messages and when, tattoo description and placement, reference photos, and the
              appointment time you book. If an Artist runs a loyalty card, we also keep which
              friend invited you, if anyone, and the friends you invite. Reference photos and descriptions are sent to a
              third-party automated image-analysis service to generate a price estimate — see
              Section 3.
            </p>
            <p className="mt-3 font-medium">From clients who sign an Artist&apos;s consent form:</p>
            <p className="mt-1">
              The name you type, your date of birth (if the Artist asks for it), your drawn signature,
              the form text you agreed to, and the time, IP address and browser you signed from. The
              form text, date of birth and signature are encrypted at rest, and only that Artist can
              download your signed copy.
            </p>
            <p className="mt-3 font-medium">From client lists an Artist imports:</p>
            <p className="mt-1">
              Name, email, phone and notes from the Artist&apos;s own file. Imported details are shown
              only to that Artist, and imported clients are not signed up for texts or sent anything.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">2. How we use it</h2>
            <p className="mt-2">
              To operate the booking flow itself: generating price estimates, showing available
              slots, sending confirmation and reminder emails (and texts, if you agree to them),
              running an Artist's loyalty card and the follow-up email they may send after a
              tattoo, and giving Artists a dashboard to manage submissions and appointments. We also use Artist contact info for billing and
              account-related communication. We don't sell personal data, and we don't use client
              submission data (photos, descriptions) for anything beyond generating that client's
              own estimate.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">3. Third parties we share data with</h2>
            <p className="mt-2">
              We rely on a small number of service providers to run the Platform, each of which
              processes data on our behalf under their own privacy/security terms:
            </p>
            <ul className="mt-2 list-inside list-disc space-y-1">
              <li>
                <span className="font-medium">Stripe</span> — processes Artist subscription
                payments, and card deposits a client pays to an Artist who has connected their own
                Stripe account. We never see or store your full card number.
              </li>
              <li>
                <span className="font-medium">Google</span> — if an Artist connects their
                calendar, we read free/busy status only (never event details) to block booked
                times. A tattoo request's reference photo and description are also sent to an
                automated image-analysis service to generate a price estimate.
              </li>
              <li>
                <span className="font-medium">Resend</span> — sends transactional emails
                (submission confirmations, booking confirmations) on our behalf.
              </li>
              <li>
                <span className="font-medium">Twilio</span> — sends text messages to clients who
                agreed to them and to Artists who added a number for booking alerts.
              </li>
              <li>
                <span className="font-medium">Neon</span> — hosts our Postgres database.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">4. Text messages</h2>
            <p className="mt-2">
              Clients only get texts after ticking the box to receive them when they send a
              request or book. Those texts are about your appointment with that Artist: a booking
              confirmation and reminders, usually a few per booking. Artists who add a mobile
              number get a text when a new request or booking comes in. Message and data rates may
              apply. Reply STOP to any text to stop getting them, or HELP for help.
            </p>
            <p className="mt-2">
              We use your mobile number only to send these texts. We don't sell, rent or share
              mobile numbers or text-message consent with third parties or affiliates for their
              marketing. The only company that receives your number is Twilio, which sends the
              texts for us.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">5. Cookies</h2>
            <p className="mt-2">
              We use a single, necessary session cookie to keep Artists logged into their
              dashboard. It's signed to prevent tampering and isn't used for advertising or
              tracking. Clients submitting a tattoo request don't get an account or a login
              cookie. If you open a friend's invite link to an Artist's booking page, we also keep
              a small cookie for up to 30 days that remembers whose invite it was, so your friend
              can get credit on their loyalty card when you book.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">6. Data retention</h2>
            <p className="mt-2">
              We keep account and submission data for as long as the account is active, plus a
              reasonable period afterward for records and legal compliance. You can request
              deletion of your data — see Section 8.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">7. Security</h2>
            <p className="mt-2">
              Passwords are hashed, never stored in plain text. Google Calendar refresh tokens
              are encrypted at rest. No system is perfectly secure, but we take reasonable steps
              to protect your data against unauthorized access.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">8. Your rights</h2>
            <p className="mt-2">
              You can ask us to access, correct, or delete the personal data we hold about you by
              emailing{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-ink-red underline">
                {CONTACT_EMAIL}
              </a>
              . Artists can also update or remove most of their own information directly from
              their dashboard settings.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">9. Children's privacy</h2>
            <p className="mt-2">
              The Platform isn't directed at children, and tattoo services generally require
              clients to be adults (or have parental involvement, per local law and the Artist's
              own policies). We don't knowingly collect data from children under 13.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">10. Changes to this policy</h2>
            <p className="mt-2">
              We may update this policy from time to time. We'll post the updated version here
              with a new effective date.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl text-ink">11. Contact</h2>
            <p className="mt-2">
              Questions about this policy? Email{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-ink-red underline">
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
