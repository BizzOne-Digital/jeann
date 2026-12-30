import { FINEKARTS_DETAILS } from "@/lib/contracts/company-details";

/** Finekarts' own details that never change from one order to the next. A manager can edit them; empty values fall back to the standard ones. */
export const COMPANY_FIELDS = [
  { field: "address", label: "Business address", fallback: FINEKARTS_DETAILS.address },
  { field: "courierAddress", label: "Address for documents by courier", fallback: FINEKARTS_DETAILS.courierAddress },
  { field: "telephone", label: "Telephone", fallback: FINEKARTS_DETAILS.telephone },
  { field: "email", label: "Email", fallback: FINEKARTS_DETAILS.email },
  { field: "signatoryName", label: "Authorized signatory", fallback: FINEKARTS_DETAILS.representative },
  { field: "signatoryTitle", label: "Signatory title", fallback: FINEKARTS_DETAILS.representativeTitle },
  { field: "corporationNumber", label: "Ontario / federal corporation number", fallback: "" },
  { field: "businessNumber", label: "Business number", fallback: "" },
  { field: "federalTaxId", label: "Federal tax ID", fallback: "" },
] as const;

export type CompanyField = (typeof COMPANY_FIELDS)[number]["field"];
export type CompanyDoc = Partial<Record<CompanyField | "bankName" | "bankAddress" | "swift" | "account" | "officer" | "contact", string | null | undefined>>;

/** The saved value of each company detail, or the standard value while none is saved. */
export function resolveCompany(doc: CompanyDoc | null | undefined): Record<CompanyField, string> {
  const out = {} as Record<CompanyField, string>;
  for (const f of COMPANY_FIELDS) out[f.field] = String(doc?.[f.field] ?? "").trim() || f.fallback;
  return out;
}

/** Free text for numbers and ids: letters, digits, spaces and a few separators. */
export const ID_PATTERN = /^[A-Za-z0-9 .\-/]*$/;
