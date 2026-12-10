import { loadDocumentWording } from "@/lib/transactions/trade-document-service";
import {
  DOCUMENT_DETAIL_FIELDS,
  cleanDocumentDetails,
  documentPrefillFromDetails,
  fieldsForKind,
  type DocumentDetails,
  type OrgKind,
} from "@/lib/organizations/document-details";
import { PLACEHOLDER_LABELS } from "@/lib/contracts/template-merge";

/**
 * The form an account holder (buyer, supplier, agent or broker) sees for a generated document: the whole wording to
 * read, the red parts that this account holder fills, and the red parts that only Finekarts completes. The black text
 * is never editable here; only admin managers change the wording itself (in the template editor).
 */
export type FormSegment = { text: string; red: boolean };
export type FormField = { key: string; label: string; value: string; multiline: boolean };
export type AccountForm = {
  /** False when staff already edited the wording by hand: it is then read-only. */
  fillable: boolean;
  lines: FormSegment[][];
  fields: FormField[];
  /** Fields of this account holder that are still empty. */
  missing: FormField[];
  /** Red parts that Finekarts completes (not this account holder's to fill). */
  staffParts: string[];
};

const RED = /\[\[([^\]]+)\]\]/g;

function redLabels(wording: string): Set<string> {
  const out = new Set<string>();
  for (const m of wording.matchAll(RED)) out.add(m[1]);
  return out;
}

function splitSegments(line: string): FormSegment[] {
  const segs: FormSegment[] = [];
  let last = 0;
  for (const m of line.matchAll(RED)) {
    const at = m.index ?? 0;
    if (at > last) segs.push({ text: line.slice(last, at), red: false });
    segs.push({ text: "[" + m[1] + "]", red: true });
    last = at + m[0].length;
  }
  if (last < line.length) segs.push({ text: line.slice(last), red: false });
  return segs.length ? segs : [{ text: "", red: false }];
}

/** The document keys a detail field fills, and the red label each one prints while empty. */
function labelsOfDetail(kind: OrgKind, key: string): string[] {
  const keys = Object.keys(documentPrefillFromDetails({ [key]: "x" }, kind === "supplier"));
  return keys.map((k) => PLACEHOLDER_LABELS[k] ?? k.replace(/([A-Z])/g, " $1").toUpperCase());
}

export async function buildAccountForm(input: {
  documentId: string;
  kind: OrgKind;
  /** What the account holder has saved so far, with any values typed in the form on top. */
  details: DocumentDetails;
}): Promise<AccountForm> {
  const details = cleanDocumentDetails(input.kind, input.details as Record<string, unknown>);
  const base = await loadDocumentWording(input.documentId, documentPrefillFromDetails(details, input.kind === "supplier"));
  if (!base || !base.wording) return { fillable: false, lines: [], fields: [], missing: [], staffParts: [] };
  const wording = base.wording;
  const reds = redLabels(wording);

  // Fields of this account holder that appear in this document.
  const fields: FormField[] = [];
  const claimed = new Set<string>();
  for (const f of fieldsForKind(input.kind)) {
    const labels = labelsOfDetail(input.kind, f.key);
    // The field belongs in the form when its label is red now, or is filled now (so it shows in the form with its value).
    const present = labels.some((l) => reds.has(l)) || Boolean(details[f.key] && wording.includes(String(details[f.key])));
    if (!present) continue;
    labels.forEach((l) => claimed.add(l));
    fields.push({ key: f.key, label: f.label, value: details[f.key] ?? "", multiline: Boolean(f.multiline) });
  }
  const missing = fields.filter((f) => !f.value.trim());
  const staffParts = [...reds].filter((l) => !claimed.has(l));
  return {
    fillable: !base.edited,
    lines: wording.split(/\r?\n/).map(splitSegments),
    fields,
    missing,
    staffParts,
  };
}

export { DOCUMENT_DETAIL_FIELDS };
