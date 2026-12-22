import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getStorageProvider } from "@/lib/storage";
import { readPrivateObject } from "@/lib/storage/local";
import { getEnv } from "@/lib/config/env";

export type EndBuyerSignMethod = "drawn" | "image" | "signed_copy";

export const SIGN_LIMITS = { signature: 2 * 1024 * 1024, passport: 10 * 1024 * 1024, signedCopy: 15 * 1024 * 1024 };

export type FileKind = "png" | "jpg" | "pdf" | null;

/** The real type of a file, from its first bytes (not from the name or the type the browser reports). */
export function sniffFile(buf: Buffer): FileKind {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  return null;
}

export const MIME: Record<Exclude<FileKind, null>, string> = { png: "image/png", jpg: "image/jpeg", pdf: "application/pdf" };

/** Reads a stored object, whichever storage is configured. */
export async function readStoredObject(key: string): Promise<Buffer> {
  if (getEnv().STORAGE_PROVIDER === "local") return readPrivateObject(key);
  const url = await getStorageProvider().getSignedUrl(key, { expiresInSeconds: 120 });
  const res = await fetch(url);
  if (!res.ok) throw new Error("storage_read_failed");
  return Buffer.from(await res.arrayBuffer());
}

/** Standard PDF fonts only draw basic Latin; anything else is shown as "?" on the page (the name is stored in full in the record). */
function latin(text: string): string {
  return text.replace(/[^\x20-\x7e -ÿ]/g, "?");
}

/**
 * Builds the signed PSA from a drawn or uploaded electronic signature: the original PSA pages (when the sent file is a PDF)
 * followed by a signature page showing the signature, the name, the time and the checksum of the file that was signed.
 */
export async function buildSignedPdf(input: {
  original: Buffer | null;
  originalChecksum: string;
  documentTitle: string;
  orderNumber?: string;
  signatoryName: string;
  signatoryTitle?: string;
  signature: Buffer;
  signatureKind: "png" | "jpg";
  /** The company stamp, placed next to the signature. */
  stamp?: { image: Buffer; kind: "png" | "jpg" };
  signedAt: Date;
}): Promise<Buffer> {
  const pdf = input.original && sniffFile(input.original) === "pdf" ? await PDFDocument.load(input.original, { ignoreEncryption: true }) : await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.1);
  let y = 780;
  const line = (text: string, opts: { b?: boolean; size?: number; gap?: number } = {}) => {
    page.drawText(latin(text), { x: 50, y, size: opts.size ?? 11, font: opts.b ? bold : font, color: ink, maxWidth: 495 });
    y -= opts.gap ?? 20;
  };
  line("Signature page", { b: true, size: 18, gap: 30 });
  line(`Document: ${input.documentTitle}`);
  if (input.orderNumber) line(`Order: ${input.orderNumber}`);
  line(`Signed by: ${input.signatoryName}${input.signatoryTitle ? `, ${input.signatoryTitle}` : ""}`);
  line(`Signed on: ${input.signedAt.toISOString().replace("T", " ").slice(0, 19)} UTC`);
  line(input.stamp ? "Method: electronic signature and company stamp" : "Method: electronic signature through a temporary link", { gap: 28 });
  const img = input.signatureKind === "png" ? await pdf.embedPng(input.signature) : await pdf.embedJpg(input.signature);
  const scale = Math.min(300 / img.width, 110 / img.height, 1);
  const w = img.width * scale;
  const h = img.height * scale;
  page.drawRectangle({ x: 48, y: y - h - 8, width: w + 4, height: h + 8, borderColor: rgb(0.7, 0.7, 0.7), borderWidth: 0.5 });
  page.drawImage(img, { x: 50, y: y - h - 4, width: w, height: h });
  let blockH = h;
  if (input.stamp) {
    const st = input.stamp.kind === "png" ? await pdf.embedPng(input.stamp.image) : await pdf.embedJpg(input.stamp.image);
    const sc = Math.min(120 / st.width, 120 / st.height, 1);
    const sw = st.width * sc;
    const sh = st.height * sc;
    page.drawImage(st, { x: 50 + w + 24, y: y - sh - 4, width: sw, height: sh });
    page.drawText("Company stamp", { x: 50 + w + 24, y: y - sh - 16, size: 7, font, color: ink });
    blockH = Math.max(h, sh);
  }
  y -= blockH + 40;
  line("Checksum (SHA-256) of the document that was signed:", { size: 9, gap: 14 });
  line(input.originalChecksum, { size: 8 });
  return Buffer.from(await pdf.save());
}
