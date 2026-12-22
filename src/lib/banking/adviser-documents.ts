import { stepNumberFor } from "@/lib/transactions/document-steps";
import { endBuyerRuleFor } from "@/lib/shipments/document-matrix";

/** Trade document types in steps 1-6 that the banking adviser must receive. */
export const ADVISER_DOCUMENT_TYPES = [
  "sco",
  "fco",
  "icpo",
  "spa",
  "proposed_lc_wording",
  "proforma_invoice",
  "letter_of_credit",
  "commercial_invoice",
  "rwa",
  "fis",
  "cis",
] as const;

/**
 * The file that goes to the bank has labelled, numbered tabs in a fixed order. The Letter of Credit
 * issued by the buyer's bank is its own tab and is not the LC wording sent with the PSA.
 */
export const BANK_FILE_TABS: { types: string[]; label: string }[] = [
  { types: ["sco", "fco"], label: "Soft / Full Corporate Offer (SCO / FCO)" },
  { types: ["icpo", "loi"], label: "Irrevocable Corporate Purchase Order (ICPO)" },
  { types: ["spa"], label: "Sales and Purchase Agreement (PSA)" },
  { types: ["proposed_lc_wording"], label: "Proposed LC Wording" },
  { types: ["proforma_invoice"], label: "Proforma Invoice" },
  { types: ["letter_of_credit"], label: "Letter of Credit (LC)" },
  { types: ["rwa", "cis", "fis", "passport_copy"], label: "Supporting documents (RWA, CIS, FIS, passports)" },
  { types: ["commercial_invoice"], label: "Commercial Invoice" },
  { types: ["inspection_report"], label: "Inspection, quality and quantity reports" },
  { types: ["certificate"], label: "Certificates" },
  { types: ["shipping_document"], label: "Shipping documents" },
  { types: ["due_diligence"], label: "Due-diligence documents" },
  { types: ["kyb"], label: "KYB documents" },
];

/** Shipping documents that are the same paper as a trade document tab. */
const SHIPPING_AS_TRADE: Record<string, string> = {
  commercial_invoice: "commercial_invoice",
  pro_forma_invoice: "proforma_invoice",
  letter_of_credit: "letter_of_credit",
};

const INSPECTION_SHIPPING = new Set([
  "certificate_of_inspection",
  "certificate_of_quality",
  "certificate_of_weight_quantity",
  "pre_shipment_inspection_certificate",
  "draft_survey_report",
  "hold_tank_cleanliness_certificate",
  "hatch_sealing_certificate",
]);

const CERTIFICATE_SHIPPING = new Set([
  "certificate_of_origin",
  "certificate_of_conformity",
  "phytosanitary_certificate",
  "health_veterinary_certificate",
  "fumigation_certificate",
  "haccp_certificate",
  "kosher_certificate",
  "halal_certificate",
  "insurance_certificate",
  "vessel_certificate",
  "verified_gross_mass_certificate",
]);

/** Kinds the bank never gets without a staff release (private company details). */
const STAFF_RELEASE_ONLY = ["kyb", "due_diligence"];

/** The kind of a document for the bank file: its trade type, or a group for shipping paperwork. */
export function adviserKindOf(documentType?: string, shippingDocumentType?: string): string | undefined {
  if (documentType && documentType !== "other") return documentType;
  if (!shippingDocumentType) return documentType;
  if (SHIPPING_AS_TRADE[shippingDocumentType]) return SHIPPING_AS_TRADE[shippingDocumentType];
  if (INSPECTION_SHIPPING.has(shippingDocumentType)) return "inspection_report";
  if (CERTIFICATE_SHIPPING.has(shippingDocumentType)) return "certificate";
  if (shippingDocumentType === "other") return documentType;
  return "shipping_document";
}

/** Tab number (starting at 1) and label of a document in the bank file. Unknown types go last, in "Other documents". */
export function bankFileTab(
  documentType: string | undefined,
  shippingDocumentType?: string,
): { tabNumber: number; tabLabel: string } {
  const kind = adviserKindOf(documentType, shippingDocumentType);
  const i = BANK_FILE_TABS.findIndex((t) => t.types.includes(String(kind)));
  if (i < 0) return { tabNumber: BANK_FILE_TABS.length + 1, tabLabel: "Other documents" };
  return { tabNumber: i + 1, tabLabel: BANK_FILE_TABS[i].label };
}

const RELEASED = ["approved", "sent", "viewed", "signed"];

export function isBankingAdviserDocument(doc: {
  documentType?: string;
  shippingDocumentType?: string;
  stepKey?: string;
  bankingVisible?: boolean;
  workflowStatus?: string;
}): boolean {
  if (!RELEASED.includes(String(doc.workflowStatus))) return false;
  const kind = adviserKindOf(doc.documentType, doc.shippingDocumentType);
  // KYB and due-diligence papers go to the bank only when Finekarts staff release them.
  if (STAFF_RELEASE_ONLY.includes(String(kind))) return Boolean(doc.bankingVisible);
  if (doc.bankingVisible) return true;
  if (doc.stepKey) return true;
  if ((ADVISER_DOCUMENT_TYPES as readonly string[]).includes(String(kind))) return true;
  // Inspection, certificate and shipping papers follow once approved, except those the matrix keeps private.
  if (doc.shippingDocumentType && ["inspection_report", "certificate", "shipping_document"].includes(String(kind))) {
    return endBuyerRuleFor(doc.shippingDocumentType) !== "never";
  }
  return false;
}

export type AdviserDocumentRow = {
  id: string;
  transactionId: string;
  transactionNumber?: string;
  side: "buyer_sale" | "supplier_purchase";
  stepNumber?: number;
  stepKey?: string;
  /** Position and label of the tab in the file sent to the bank. */
  tabNumber: number;
  tabLabel: string;
  documentType: string;
  title: string;
  status: string;
  signed: boolean;
  filename?: string;
  mimeType?: string;
  isPdf: boolean;
  downloadHref: string;
};

export function buildAdviserDocumentRow(
  doc: {
    _id: unknown;
    transactionId?: unknown;
    documentType?: string;
    stepKey?: string;
    title: string;
    workflowStatus: string;
    shippingDocumentType?: string;
    category?: string;
  },
  ctx: {
    side: "buyer_sale" | "supplier_purchase";
    transactionNumber?: string;
    filename?: string;
    mimeType?: string;
  },
): AdviserDocumentRow {
  const stepNumber = stepNumberFor(doc.stepKey, ctx.side === "buyer_sale" ? "buyer" : "supplier");
  const tab = bankFileTab(doc.documentType, doc.shippingDocumentType);
  return {
    tabNumber: tab.tabNumber,
    tabLabel: tab.tabLabel,
    id: String(doc._id),
    transactionId: String(doc.transactionId),
    transactionNumber: ctx.transactionNumber,
    side: ctx.side,
    stepNumber,
    stepKey: doc.stepKey,
    documentType: doc.documentType ?? doc.shippingDocumentType ?? doc.category ?? "other",
    title: doc.title,
    status: doc.workflowStatus,
    signed: doc.workflowStatus === "signed",
    filename: ctx.filename,
    mimeType: ctx.mimeType,
    isPdf:
      ctx.mimeType === "application/pdf" || Boolean(ctx.filename?.toLowerCase().endsWith(".pdf")),
    downloadHref: `/api/banking/documents/${String(doc._id)}/download`,
  };
}
