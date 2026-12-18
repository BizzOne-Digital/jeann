import { describe, expect, it } from "vitest";
import { DOCUMENT_MATRIX, MATRIX_NEW_TYPES, endBuyerRuleFor, issuerLabels, matrixFor } from "@/lib/shipments/document-matrix";
import { SHIPPING_DOCUMENT_CATALOGUE } from "@/lib/shipments/checklist-service";

describe("commodity trade document matrix", () => {
  it("has the 25 documents of the client's matrix", () => {
    expect(DOCUMENT_MATRIX).toHaveLength(25);
  });

  it("every document type in the matrix exists in the platform catalogue", () => {
    for (const m of DOCUMENT_MATRIX) for (const t of m.types) expect(SHIPPING_DOCUMENT_CATALOGUE[t], t).toBeTruthy();
  });

  it("the documents the matrix adds are in the catalogue and in the matrix", () => {
    for (const t of Object.keys(MATRIX_NEW_TYPES)) {
      expect(SHIPPING_DOCUMENT_CATALOGUE[t]).toBe(MATRIX_NEW_TYPES[t]);
      expect(matrixFor(t), t).toBeTruthy();
    }
  });

  it("documents the matrix says never to share with the end buyer stay hidden", () => {
    for (const t of ["freight_invoice", "equipment_interchange_receipt", "mates_receipt", "customs_export_declaration"]) {
      expect(endBuyerRuleFor(t), t).toBe("never");
    }
    expect(endBuyerRuleFor("customs_import_declaration")).toBe("allowed");
    expect(endBuyerRuleFor("commercial_invoice")).toBe("allowed");
    expect(endBuyerRuleFor("booking_confirmation")).toBe("restricted");
  });

  it("names who issues each document", () => {
    expect(issuerLabels(matrixFor("switch_bill_of_lading")!)).toContain("Carrier");
    expect(issuerLabels(matrixFor("certificate_of_quality")!)).toContain("Inspector");
    expect(issuerLabels(matrixFor("letter_of_credit")!)).toContain("Bank");
  });
});
