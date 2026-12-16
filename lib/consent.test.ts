import { buildConsentPdf, openConsent, sealConsent, validDateOfBirth, validSignature } from "./consent";

process.env.TOKEN_ENCRYPTION_KEY = process.env.TOKEN_ENCRYPTION_KEY ?? "11".repeat(32);

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
  console.log("ok:", msg);
}

// 1x1 transparent PNG
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

async function main() {
  assert(validSignature(PNG), "a real PNG signature passes");
  assert(!validSignature("data:image/jpeg;base64,AAAA"), "not a PNG is refused");
  assert(!validSignature("data:image/png;base64,QUJDREVGR0g="), "PNG label without PNG bytes is refused");
  assert(!validSignature("data:image/png;base64," + "A".repeat(500_000)), "huge signature is refused");

  const now = new Date("2026-12-15T12:00:00Z");
  assert(validDateOfBirth("1990-02-28", now), "real date passes");
  assert(!validDateOfBirth("1990-02-30", now), "impossible date refused");
  assert(!validDateOfBirth("2030-01-01", now), "future date refused");
  assert(!validDateOfBirth("02/28/1990", now), "other formats refused");

  const sealed = sealConsent({ body: "I agree — “quotes”", dateOfBirth: "1990-02-28", signatureDataUrl: PNG });
  assert(!sealed.includes("1990"), "stored copy is not readable");
  const opened = openConsent(sealed);
  assert(opened.dateOfBirth === "1990-02-28" && opened.body.includes("agree"), "opens back to the same form");

  const pdf = await buildConsentPdf({
    formTitle: "Release",
    artistName: "Loyal Test",
    signerName: "Ana Lopez",
    clientEmail: "ana@example.com",
    signedAt: now,
    timeZone: "America/Denver",
    ipAddress: "1.2.3.4",
    appointmentText: "Friday",
    payload: { ...opened, body: "Line one\n\n" + "word ".repeat(2000) + "\nemoji 🙂 and “smart” quotes" },
  });
  assert(Buffer.from(pdf.subarray(0, 5)).toString() === "%PDF-", "PDF builds, long text and odd characters included");
  console.log("all consent checks passed");
}

main();
