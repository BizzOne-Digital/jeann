/** The document parts that Finekarts' bank details fill. These keys are the seller's bank on a buyer order (Finekarts is the seller). */
export const BANK_FIELDS = [
  { field: "bankName", key: "sellerBankName", label: "Bank name" },
  { field: "bankAddress", key: "sellerBankAddress", label: "Bank branch address" },
  { field: "swift", key: "sellerBankSwift", label: "SWIFT / BIC code" },
  { field: "account", key: "sellerBankAccount", label: "Account number / IBAN" },
  { field: "officer", key: "sellerBankOfficer", label: "Bank officer name" },
  { field: "contact", key: "sellerBankContact", label: "Bank telephone or email" },
] as const;

export type BankField = (typeof BANK_FIELDS)[number]["field"];

/** Maps the saved bank details to the document keys. Empty values are left out so the part stays red until filled. */
export function bankPrefill(doc: Partial<Record<BankField, string | null | undefined>> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!doc) return out;
  for (const f of BANK_FIELDS) {
    const v = String(doc[f.field] ?? "").trim();
    if (v) out[f.key] = v;
  }
  return out;
}

/** A SWIFT/BIC code is 8 or 11 letters and digits. Empty is allowed. */
export const SWIFT_PATTERN = /^[A-Za-z]{4}[A-Za-z]{2}[A-Za-z0-9]{2}([A-Za-z0-9]{3})?$/;
