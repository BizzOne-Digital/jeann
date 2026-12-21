/**
 * The account holder's side of a document (buyer, agent for the end buyer). Finekarts fixes the black text and its own red
 * parts; the account holder fills only the red parts listed here, and only on the documents listed here.
 *
 * The buying portal fills one document only: the LOI or the ICPO (client, 2026-12-22). The SCO and FCO are received and
 * reviewed. The PSA, the LC wording, the Proforma Invoice and the Commercial Invoice are completed entirely by Finekarts;
 * on the PSA the buyer only signs, stamps and attaches the passport. Only admin can change the locked clauses.
 */
export const HOLDER_FILLABLE_TYPES = ["loi", "icpo"] as const;

/** The red parts that belong to the account holder. Anything not listed here is completed by Finekarts. */
export const HOLDER_KEYS: ReadonlySet<string> = new Set([
  "buyerContact",
  "buyerAddress",
  "buyerTelephone",
  "buyerEmail",
  "buyerSignatory",
  "buyerTitle",
  "buyerRegNumber",
  "buyerSalutation",
  "buyerInquiryRef",
  "icpoRef",
  "destinationPort",
  "shipmentSchedule",
  "issuingBank",
  "consigneeCompany",
  "consigneeContact",
  "consigneeAddress",
  "consigneeVat",
  "consigneeEmail",
  "consigneePhone",
  "documentsAddress",
  "lcNumber",
  "lcIssueDate",
  "lcExpiryDate",
  "lcExpiryCountry",
  "latestShipmentDate",
  "confirmationInstructions",
]);

/** Filled by the platform itself, never typed. */
export const HOLDER_AUTOMATIC: ReadonlySet<string> = new Set(["date", "transactionNumber", "buyerSignature"]);

export const HOLDER_LONG: ReadonlySet<string> = new Set(["confirmationInstructions", "buyerAddress", "consigneeAddress", "documentsAddress"]);

export type HolderBlock = { type?: string; content: string; order: number };
export type HolderField = { key: string; label: string; context: string; long: boolean };

const TOKEN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

function plain(text: string) {
  return text.replace(/\{\{[^}]*\}\}/g, "").replace(/\[\[[^\]]*\]\]/g, "").replace(/[*_#]|\[(center|left|right)\]/g, "").trim();
}

export function isHolderFillable(documentType: string | undefined | null): boolean {
  return Boolean(documentType && (HOLDER_FILLABLE_TYPES as readonly string[]).includes(documentType));
}

/** The account holder's red parts of this document, in the order they appear, each with a few words of context. */
export function holderFieldsOf(blocks: HolderBlock[], labels: Record<string, string>): HolderField[] {
  const seen = new Set<string>();
  const out: HolderField[] = [];
  for (const b of [...blocks].sort((a, c) => a.order - c.order)) {
    for (const line of b.content.split(/\r?\n/)) {
      let m: RegExpExecArray | null;
      TOKEN.lastIndex = 0;
      while ((m = TOKEN.exec(line))) {
        const key = m[1];
        if (HOLDER_AUTOMATIC.has(key) || !HOLDER_KEYS.has(key) || seen.has(key)) continue;
        seen.add(key);
        const before = plain(line.slice(0, m.index));
        out.push({
          key,
          label: labels[key] ?? key.replace(/([A-Z])/g, " $1").toUpperCase(),
          context: before.length > 60 ? "..." + before.slice(-60) : before,
          long: HOLDER_LONG.has(key),
        });
      }
    }
  }
  return out;
}

/** Keeps only the account holder's own keys that appear in the document; trims and caps every value. */
export function cleanHolderValues(raw: Record<string, unknown>, allowed: string[]): Record<string, string> {
  const ok = new Set(allowed);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (!ok.has(k) || typeof v !== "string") continue;
    const t = v.trim();
    if (t) out[k] = t.slice(0, HOLDER_LONG.has(k) ? 1500 : 300);
  }
  return out;
}
