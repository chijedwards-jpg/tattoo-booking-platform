/**
 * Reads a client list exported from another booking app or a spreadsheet.
 * Pure functions, so they can be tested without a database.
 */

export const MAX_IMPORT_ROWS = 2000;
export const MAX_IMPORT_BYTES = 1_000_000;

/** Splits CSV text into rows of cells. Handles quoted cells, "" escapes and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

type Field = "name" | "firstName" | "lastName" | "email" | "phone" | "notes";

const HEADER_NAMES: Record<Field, string[]> = {
  name: ["name", "full name", "fullname", "client", "client name", "customer", "customer name", "contact", "contact name"],
  firstName: ["first name", "firstname", "first", "given name"],
  lastName: ["last name", "lastname", "last", "surname", "family name"],
  email: ["email", "e-mail", "email address", "e-mail address", "mail"],
  phone: ["phone", "phone number", "mobile", "mobile phone", "cell", "cell phone", "telephone", "tel", "number"],
  notes: ["notes", "note", "comments", "comment", "description", "details"],
};

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/-/g, "").replace(/[_.]+/g, " ").replace(/\s+/g, " ");
}

export type ImportRow = { email: string; name: string | null; phone: string | null; notes: string | null };

export type ParsedImport =
  | { ok: true; rows: ImportRow[]; skippedNoEmail: number; skippedDuplicate: number; tooMany: boolean }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

function clean(value: string | undefined, max: number): string | null {
  const v = (value ?? "").trim().replace(/\s+/g, " ");
  return v ? v.slice(0, max) : null;
}

/** Turns CSV text into client rows. Needs a header row with an email column. */
export function readClientCsv(text: string): ParsedImport {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: "That file is too big. The limit is 1 MB." };
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, error: "That file has no client rows." };

  const header = table[0].map(normalizeHeader);
  const col: Partial<Record<Field, number>> = {};
  for (const field of Object.keys(HEADER_NAMES) as Field[]) {
    const idx = header.findIndex((h) => HEADER_NAMES[field].includes(h));
    if (idx >= 0) col[field] = idx;
  }
  if (col.email === undefined) {
    return { ok: false, error: "We couldn't find an email column. The first row should name the columns, like Name, Email, Phone, Notes." };
  }

  const rows: ImportRow[] = [];
  const seen = new Set<string>();
  let skippedNoEmail = 0;
  let skippedDuplicate = 0;
  let tooMany = false;

  for (const cells of table.slice(1)) {
    const email = (cells[col.email] ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 254) {
      skippedNoEmail++;
      continue;
    }
    if (seen.has(email)) {
      skippedDuplicate++;
      continue;
    }
    if (rows.length >= MAX_IMPORT_ROWS) {
      tooMany = true;
      break;
    }
    seen.add(email);

    let name = col.name !== undefined ? clean(cells[col.name], 120) : null;
    if (!name && (col.firstName !== undefined || col.lastName !== undefined)) {
      const first = col.firstName !== undefined ? cells[col.firstName] : "";
      const last = col.lastName !== undefined ? cells[col.lastName] : "";
      name = clean(`${first ?? ""} ${last ?? ""}`, 120);
    }
    rows.push({
      email,
      name,
      phone: col.phone !== undefined ? clean(cells[col.phone], 40) : null,
      notes: col.notes !== undefined ? clean(cells[col.notes], 2000) : null,
    });
  }

  return { ok: true, rows, skippedNoEmail, skippedDuplicate, tooMany };
}
