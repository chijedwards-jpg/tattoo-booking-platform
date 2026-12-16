import { NextRequest, NextResponse } from "next/server";
import { getSessionArtistId } from "@/lib/auth";
import { imageResponse, PRIVATE_IMAGE_CACHE } from "@/lib/imageResponse";
import { loadOneRequestImage } from "@/lib/submissionImages";

export async function GET(
  _req: NextRequest,
  props: { params: Promise<{ id: string; index: string }> }
) {
  const params = await props.params;
  const artistId = await getSessionArtistId();
  if (!artistId) {
    return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  }

  // Loads just the one photo asked for, not every photo on the request.
  const index = Number(params.index);
  if (!Number.isInteger(index) || index < 0 || index > 20) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const row = await loadOneRequestImage(params.id, index);
  if (!row || row.artistId !== artistId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return imageResponse(row.image ?? undefined, PRIVATE_IMAGE_CACHE);
}
