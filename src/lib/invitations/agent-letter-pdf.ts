import { readFile } from "fs/promises";
import path from "path";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { FINEKARTS_DETAILS } from "@/lib/contracts/company-details";
import { agentInvitationLetter } from "@/lib/invitations/agent-letter";

const NAVY = rgb(0.06, 0.15, 0.3);
const GREY = rgb(0.35, 0.37, 0.4);

/** The Finekarts logo: from the site itself first (always deployed), then from the project folder. Null when neither works. */
async function loadLogo(): Promise<Uint8Array | null> {
  const base = process.env.APP_URL?.replace(/\/$/, "");
  if (base) {
    try {
      const res = await fetch(`${base}/brand/finekarts-logo.png`, { signal: AbortSignal.timeout(5000) });
      if (res.ok && (res.headers.get("content-type") ?? "").includes("image")) return new Uint8Array(await res.arrayBuffer());
    } catch {
      /* fall through */
    }
  }
  try {
    return new Uint8Array(await readFile(path.join(process.cwd(), "public", "brand", "finekarts-logo.png")));
  } catch {
    return null;
  }
}

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** The Agent invitation letter as an official letter: logo, letterhead, the letter, and a footer with the company details. */
export async function agentInvitationLetterPdf(input: { firstName: string; lastName: string; companyAddress?: string; date?: Date }): Promise<Buffer> {
  const d = FINEKARTS_DETAILS;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logoBytes = await loadLogo();
  const logo = logoBytes ? await pdf.embedPng(logoBytes).catch(() => null) : null;

  const W = 595.28, H = 841.89, M = 56, size = 10.5, lead = 15;
  // The letter text starts after its own three header lines; the closing address block is replaced by the page footer.
  const lines = agentInvitationLetter(input).split("\n");
  const body = lines.slice(lines.indexOf("") + 1, -3);

  let page = pdf.addPage([W, H]);
  const footer = (p: typeof page) => {
    p.drawLine({ start: { x: M, y: 60 }, end: { x: W - M, y: 60 }, thickness: 0.8, color: NAVY });
    p.drawText(`${d.name}  |  ${d.address}`, { x: M, y: 46, size: 8, font, color: GREY });
    p.drawText(`Tel: ${d.telephone}  |  Email: ${d.email}`, { x: M, y: 35, size: 8, font, color: GREY });
  };
  const header = (p: typeof page) => {
    let textX = M;
    if (logo) {
      p.drawImage(logo, { x: M, y: H - M - 52, width: 52, height: 52 });
      textX = M + 64;
    }
    p.drawText(d.name.toUpperCase(), { x: textX, y: H - M - 20, size: 17, font: bold, color: NAVY });
    p.drawText(d.address, { x: textX, y: H - M - 34, size: 8.5, font, color: GREY });
    p.drawText(`Tel: ${d.telephone}  |  Email: ${d.email}`, { x: textX, y: H - M - 45, size: 8.5, font, color: GREY });
    p.drawLine({ start: { x: M, y: H - M - 62 }, end: { x: W - M, y: H - M - 62 }, thickness: 1.5, color: NAVY });
  };
  header(page);
  footer(page);

  let y = H - M - 90;
  for (const raw of body) {
    const isSubject = raw.startsWith("Subject:");
    const f = isSubject ? bold : font;
    const wrapped = raw === "" ? [""] : wrap(raw, f, size, W - 2 * M);
    for (const l of wrapped) {
      if (y < 85) {
        page = pdf.addPage([W, H]);
        header(page);
        footer(page);
        y = H - M - 90;
      }
      if (l) page.drawText(l, { x: M, y, size, font: f, color: rgb(0.1, 0.1, 0.1) });
      y -= raw === "" ? lead * 0.6 : lead;
    }
  }
  return Buffer.from(await pdf.save());
}
