import { parseCsv, readClientCsv } from "./csvImport";

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
  console.log("ok:", msg);
}

const t = parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\n\n');
assert(t.length === 2, "blank lines dropped, CRLF handled");
assert(t[1][0] === "x, y", "comma inside quotes kept");
assert(t[1][1] === 'say "hi"\nthere', "escaped quotes and newline inside quotes");

const r = readClientCsv(
  "﻿First Name,Last_Name,E-mail,Mobile,Comments\n" +
    "Ana,Lopez,ANA@Example.com,555-1111,Likes fine line\n" +
    "Ben,,ben@example.com,,\n" +
    "No,Email,,555,\n" +
    "Dup,Person,ana@example.com,,\n"
);
assert(r.ok, "file with first/last name columns reads");
if (r.ok) {
  assert(r.rows.length === 2, "two clients");
  assert(r.rows[0].email === "ana@example.com", "email lowercased");
  assert(r.rows[0].name === "Ana Lopez", "first and last joined");
  assert(r.rows[0].phone === "555-1111" && r.rows[0].notes === "Likes fine line", "phone and notes read");
  assert(r.rows[1].name === "Ben" && r.rows[1].phone === null, "empty cells become null");
  assert(r.skippedNoEmail === 1 && r.skippedDuplicate === 1, "skips counted");
}

const noEmail = readClientCsv("Name,Phone\nAna,555\n");
assert(!noEmail.ok, "no email column is refused");

const big = readClientCsv("email\n" + Array.from({ length: 2005 }, (_, i) => `c${i}@x.com`).join("\n"));
assert(big.ok && big.rows.length === 2000 && big.tooMany, "row cap");

console.log("all csv import checks passed");
