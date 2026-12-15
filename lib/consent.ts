import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { decrypt, encrypt } from "./crypto";

/**
 * Consent forms: each artist writes their own wording (this site supplies
 * no legal text). A client's signed copy keeps the text as it stood when
 * they signed, their date of birth and their drawn signature, encrypted.
 */

export const MAX_FORM_BODY = 20_000;
export const MAX_SIGNATURE_BYTES = 300_000;

export type ConsentPayload = {
  body: string;
  dateOfBirth: string | null;
  signatureDataUrl: string;
};

export function sealConsent(payload: ConsentPayload): string {
  return encrypt(JSON.stringify(payload));
}

export function openConsent(encrypted: string): ConsentPayload {
  return JSON.parse(decrypt(encrypted)) as ConsentPayload;
}

const PNG_PREFIX = "data:image/png;base64,";

/** The drawn signature must be a small PNG from the signing pad. */
export function validSignature(dataUrl: string): boolean {
  if (!dataUrl.startsWith(PNG_PREFIX)) return false;
  const b64 = dataUrl.slice(PNG_PREFIX.length);
  if (b64.length === 0 || b64.length > MAX_SIGNATURE_BYTES * 1.4) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return false;
  const bytes = Buffer.from(b64, "base64");
  // PNG files start with these 8 bytes.
  return bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
}

/** A real calendar date in the past, as YYYY-MM-DD. */
export function validDateOfBirth(value: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return false;
  return d < now && d.getUTCFullYear() >= 1900;
}

// The PDF's standard font only covers basic Latin characters.
function pdfSafe(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E\n -ÿ]/g, "?");
}

/** Builds the downloadable PDF of one signed form. */
export async function buildConsentPdf(params: {
  formTitle: string;
  artistName: string;
  signerName: string;
  clientEmail: string;
  signedAt: Date;
  timeZone: string;
  ipAddress: string | null;
  appointmentText: string | null;
  payload: ConsentPayload;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [612, 792];
  const margin = 56;
  const width = pageSize[0] - margin * 2;
  let page = pdf.addPage(pageSize);
  let y = pageSize[1] - margin;

  function newPageIfNeeded(height: number) {
    if (y - height < margin) {
      page = pdf.addPage(pageSize);
      y = pageSize[1] - margin;
    }
  }

  function wrap(text: string, size: number, f = font): string[] {
    const out: string[] = [];
    for (const para of pdfSafe(text).split("\n")) {
      if (para.trim() === "") {
        out.push("");
        continue;
      }
      let line = "";
      for (const word of para.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(next, size) > width && line) {
          out.push(line);
          line = word;
        } else line = next;
      }
      out.push(line);
    }
    return out;
  }

  function write(text: string, size = 10.5, f = font, gap = 4) {
    for (const line of wrap(text, size, f)) {
      newPageIfNeeded(size + gap);
      page.drawText(line, { x: margin, y: y - size, size, font: f, color: rgb(0.1, 0.1, 0.1) });
      y -= size + gap;
    }
  }

  const signedText = params.signedAt.toLocaleString("en-US", {
    timeZone: params.timeZone,
    timeZoneName: "short",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  write(params.formTitle, 18, bold, 8);
  write(`Artist: ${params.artistName}`);
  if (params.appointmentText) write(`Appointment: ${params.appointmentText}`);
  y -= 8;
  write(params.payload.body);
  y -= 12;
  write("Signed by", 12, bold, 6);
  write(`Name: ${params.signerName}`);
  write(`Email: ${params.clientEmail}`);
  if (params.payload.dateOfBirth) write(`Date of birth: ${params.payload.dateOfBirth}`);
  write(`Signed: ${signedText}`);
  if (params.ipAddress) write(`IP address: ${params.ipAddress}`);
  write("The signer ticked a box agreeing to the form above, then drew this signature:");

  const png = await pdf.embedPng(params.payload.signatureDataUrl);
  const scale = Math.min(240 / png.width, 90 / png.height, 1);
  const w = png.width * scale;
  const h = png.height * scale;
  newPageIfNeeded(h + 10);
  page.drawImage(png, { x: margin, y: y - h - 4, width: w, height: h });
  y -= h + 14;

  write("Signed electronically through Tattoo Booking Platform. The wording above is the artist's own.", 8.5);
  return pdf.save();
}
