import { describe, expect, it } from "vitest";
import { cleanHolderValues, holderFieldsOf, isHolderFillable } from "@/lib/documents/holder-form";
import { storedFileBytes } from "@/lib/portal/intermediary-deals";

const blocks = [
  { type: "paragraph", order: 1, content: "Price {{unitPrice}} for {{quantity}} to {{destinationPort}}." },
  { type: "paragraph", order: 2, content: "Signed by {{buyerSignatory}} on {{date}} {{buyerSignature}}." },
  { type: "paragraph", order: 3, content: "Again {{destinationPort}} and {{sellerName}}." },
];

describe("account holder form", () => {
  it("offers only the account holder's own red parts, once each, in document order", () => {
    const keys = holderFieldsOf(blocks, {}).map((f) => f.key);
    expect(keys).toEqual(["destinationPort", "buyerSignatory"]);
  });

  it("never offers Finekarts' price, quantity, seller or automatic parts", () => {
    const keys = holderFieldsOf(blocks, {}).map((f) => f.key);
    for (const k of ["unitPrice", "quantity", "sellerName", "date", "buyerSignature"]) expect(keys).not.toContain(k);
  });

  it("drops every key that is not the account holder's and trims the rest", () => {
    const out = cleanHolderValues(
      { destinationPort: "  Bilbao, ES ", unitPrice: "1.00", sellerName: "Evil", buyerSignatory: "", nested: { a: 1 } },
      ["destinationPort", "buyerSignatory"],
    );
    expect(out).toEqual({ destinationPort: "Bilbao, ES" });
  });

  it("allows the documents the account holder completes and no others", () => {
    for (const t of ["loi", "icpo"]) expect(isHolderFillable(t)).toBe(true);
    for (const t of ["sco", "fco", "spa", "proposed_lc_wording", "proforma_invoice", "commercial_invoice", undefined]) expect(isHolderFillable(t as string)).toBe(false);
  });
});

describe("stored file bytes", () => {
  it("reads a Buffer and a BSON Binary alike (a Binary used to give an empty download)", () => {
    const data = Buffer.from("%PDF-test");
    expect(storedFileBytes(data).toString()).toBe("%PDF-test");
    expect(storedFileBytes({ buffer: data }).toString()).toBe("%PDF-test");
  });
});
