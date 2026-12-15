import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getSessionArtistId } from "@/lib/auth";
import { normalizePhone } from "@/lib/sms";

const ProfileSchema = z.object({
  name: z.string().trim().min(1).max(100),
  bio: z.string().max(2000).nullable(),
  location: z.string().max(200).nullable(),
  // Where to text the artist about new requests and bookings. Optional so
  // an older copy of the form that doesn't send it leaves it alone.
  phone: z.string().trim().max(30).nullable().optional(),
});

export async function PATCH(req: NextRequest) {
  const artistId = await getSessionArtistId();
  if (!artistId) {
    return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = ProfileSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { phone, ...rest } = parsed.data;
  let normalizedPhone: string | null | undefined = undefined;
  if (phone !== undefined) {
    normalizedPhone = phone ? normalizePhone(phone) : null;
    if (phone && !normalizedPhone) {
      return NextResponse.json(
        { error: "That phone number doesn't look right. Use a 10-digit US number, or + and your country code." },
        { status: 400 }
      );
    }
  }

  await prisma.artist.update({
    where: { id: artistId },
    data: { ...rest, ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}) },
  });

  // Not the artist row: it carries the password hash.
  return NextResponse.json({ ok: true });
}
