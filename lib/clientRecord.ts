import type { Prisma, PrismaClient, Client } from "@prisma/client";
import { normalizePhone, smsConsentUpdate } from "./sms";

/**
 * Client rows are shared between artists, one per email, and the public
 * request and flash forms ask for nothing but an email to find one. So those
 * forms must never let whoever types an email change what's saved for that
 * person: a stranger could otherwise rename a client or point their texts at
 * another phone. An existing client's name and phone are only filled in when
 * they're blank, and the text opt-in only changes for the phone already on
 * file.
 */

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

type ContactInput = { name?: string; phone?: string; textConsent?: boolean };

/** What a public form may change on a client who already exists. Pure, for tests. */
export function contactUpdateForExisting(
  existing: { name: string | null; phone: string | null },
  input: ContactInput,
  now = new Date()
): Prisma.ClientUpdateInput {
  const data: Prisma.ClientUpdateInput = {};
  if (!existing.name && input.name) data.name = input.name;

  const storedPhone = normalizePhone(existing.phone);
  const givenPhone = normalizePhone(input.phone);
  if (!storedPhone && givenPhone) {
    data.phone = input.phone;
    Object.assign(data, smsConsentUpdate(input.phone, input.textConsent, now));
  } else if (storedPhone && givenPhone === storedPhone) {
    Object.assign(data, smsConsentUpdate(input.phone, input.textConsent, now));
  }
  return data;
}

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Finds the client with this email (ignoring capital letters) or creates one.
 * An existing client's details only get filled in where blank.
 */
export async function findOrCreateClientFromForm(
  db: Db,
  input: ContactInput & { email: string }
): Promise<Client> {
  const email = normalizeEmail(input.email);
  const find = () =>
    db.client.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      orderBy: { createdAt: "asc" },
    });

  const existing = await find();
  if (existing) {
    const data = contactUpdateForExisting(existing, input);
    return Object.keys(data).length ? db.client.update({ where: { id: existing.id }, data }) : existing;
  }

  return db.client.create({
    data: {
      email,
      name: input.name,
      phone: input.phone,
      ...smsConsentUpdate(input.phone, input.textConsent),
    },
  });
}
