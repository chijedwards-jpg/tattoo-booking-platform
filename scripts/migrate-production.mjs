// Runs before `next build`. On Vercel's production build only, it applies
// any database migrations that haven't run yet, so new columns exist before
// the new code goes live. If a migration fails, the build stops and the
// site keeps running the previous version.
//
// Preview builds use the same database, so they deliberately skip this:
// a branch must never change the live database before it's merged.
import { execSync } from "node:child_process";

if (process.env.VERCEL_ENV === "production") {
  console.log("Applying database migrations before the production build…");
  execSync("npx prisma migrate deploy", { stdio: "inherit" });
} else {
  console.log(`Skipping database migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}).`);
}
