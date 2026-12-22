import { describe, expect, it } from "vitest";
import { adviserKindOf, bankFileTab, isBankingAdviserDocument } from "@/lib/banking/adviser-documents";

const base = { workflowStatus: "approved" };

describe("documents for the banking adviser", () => {
  it("groups shipping paperwork into its own tabs", () => {
    expect(bankFileTab(undefined, "certificate_of_inspection").tabLabel).toMatch(/Inspection/);
    expect(bankFileTab(undefined, "certificate_of_weight_quantity").tabLabel).toMatch(/quantity/);
    expect(bankFileTab(undefined, "phytosanitary_certificate").tabLabel).toBe("Certificates");
    expect(bankFileTab(undefined, "ocean_bill_of_lading").tabLabel).toBe("Shipping documents");
    expect(bankFileTab(undefined, "packing_list").tabLabel).toBe("Shipping documents");
    expect(bankFileTab("due_diligence").tabLabel).toMatch(/Due-diligence/);
    expect(bankFileTab("kyb").tabLabel).toMatch(/KYB/);
  });

  it("puts a shipping commercial invoice on the Commercial Invoice tab", () => {
    expect(adviserKindOf(undefined, "commercial_invoice")).toBe("commercial_invoice");
    expect(bankFileTab(undefined, "commercial_invoice").tabLabel).toBe("Commercial Invoice");
  });

  it("releases inspection, certificate and shipping papers once approved", () => {
    expect(isBankingAdviserDocument({ ...base, shippingDocumentType: "certificate_of_quality" })).toBe(true);
    expect(isBankingAdviserDocument({ ...base, shippingDocumentType: "ocean_bill_of_lading" })).toBe(true);
    expect(isBankingAdviserDocument({ ...base, shippingDocumentType: "halal_certificate" })).toBe(true);
  });

  it("does not release drafts", () => {
    expect(isBankingAdviserDocument({ workflowStatus: "draft", shippingDocumentType: "packing_list" })).toBe(false);
  });

  it("keeps the export declaration and unclassified papers back", () => {
    expect(isBankingAdviserDocument({ ...base, shippingDocumentType: "customs_export_declaration" })).toBe(false);
    expect(isBankingAdviserDocument({ ...base, shippingDocumentType: "other" })).toBe(false);
  });

  it("releases KYB and due-diligence only when staff release them", () => {
    expect(isBankingAdviserDocument({ ...base, documentType: "kyb" })).toBe(false);
    expect(isBankingAdviserDocument({ ...base, documentType: "due_diligence", stepKey: "x" })).toBe(false);
    expect(isBankingAdviserDocument({ ...base, documentType: "kyb", bankingVisible: true })).toBe(true);
    expect(isBankingAdviserDocument({ ...base, documentType: "due_diligence", bankingVisible: true })).toBe(true);
  });

  it("still releases the trade documents as before", () => {
    expect(isBankingAdviserDocument({ ...base, documentType: "spa" })).toBe(true);
    expect(isBankingAdviserDocument({ ...base, documentType: "other" })).toBe(false);
  });
});
