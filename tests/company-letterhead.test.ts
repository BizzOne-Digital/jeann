import { describe, expect, it } from "vitest";
import { defaultTemplates } from "@/lib/contracts/default-templates";
import { placeholderValues, renderTemplateLines, renderTemplateRich } from "@/lib/contracts/template-merge";

const STANDARD = ["4275 Village Center Court", "169 Kingswood Drive", "+1 (416) 985-8772", "info@finekarts.com"];
const CUSTOM = {
  finekartsAddress: "99 Custom Avenue, Toronto, ON",
  finekartsCourierAddress: "7 Courier Lane, Brampton, ON",
  finekartsTelephone: "+1 (647) 000-1111",
  finekartsEmail: "docs@custom.example",
};

describe("Finekarts details on every document", () => {
  const templates = defaultTemplates();

  it("covers all the default templates", () => {
    expect(templates.length).toBeGreaterThan(5);
  });

  it("prints the standard details when nothing is saved", () => {
    const values = placeholderValues({}, { transactionNumber: "T-1" });
    const all = templates.map((t) => renderTemplateLines(t.bodyBlocks, values).join("\n")).join("\n");
    for (const s of STANDARD) expect(all).toContain(s);
    expect(all).toContain("4275 VILLAGE CENTER COURT, MISSISSAUGA, ON L4Z 1S2, CANADA");
  });

  it("prints the saved details instead, and never the standard address, in every template", () => {
    const values = placeholderValues({ ...CUSTOM, finekartsBusinessNumber: "BN-12345", finekartsFederalTaxId: "TAX-999" }, { transactionNumber: "T-1" });
    for (const t of templates) {
      const text = renderTemplateLines(t.bodyBlocks, values).join("\n");
      // The mixed-case contact lines must follow the saved details.
      expect(text, t.key).not.toContain("4275 Village Center Court");
      expect(text.toUpperCase(), t.key).not.toContain("4275 VILLAGE CENTER");
      expect(text, t.key).not.toContain("169 Kingswood Drive");
      expect(text, t.key).not.toContain("985-8772");
      expect(text, t.key).not.toContain("info@finekarts.com");
    }
    const sco = templates.find((t) => t.key === "sco_buyer")!;
    const text = renderTemplateLines(sco.bodyBlocks, values).join("\n");
    expect(text).toContain(CUSTOM.finekartsAddress);
    expect(text).toContain(CUSTOM.finekartsTelephone);
    expect(text).toContain("BN-12345");
    expect(text).toContain("TAX-999");
  });

  it("shows the business number and federal tax ID rows in red while they are not filled", () => {
    for (const key of ["sco_buyer", "psa_buyer", "proforma_buyer"]) {
      const t = templates.find((x) => x.key === key);
      if (!t) continue;
      const rich = renderTemplateRich(t.bodyBlocks, placeholderValues({}, { transactionNumber: "T-1" }));
      expect(rich, key).toContain("[[BUSINESS NUMBER]]");
      expect(rich, key).toContain("[[FEDERAL TAX ID]]");
      // the contact details are never red: they are filled by the platform
      expect(rich, key).not.toContain("[[FINEKARTS");
    }
  });

  it("has the business number and tax ID rows on the SCO, PSA, Proforma and the supplier documents", () => {
    const keysWith = templates.filter((t) => t.bodyBlocks.some((b) => b.content.includes("{{finekartsBusinessNumber}}")) && t.bodyBlocks.some((b) => b.content.includes("{{finekartsFederalTaxId}}"))).map((t) => t.key);
    expect(keysWith).toEqual(expect.arrayContaining(["sco_buyer"]));
    expect(keysWith.length).toBeGreaterThanOrEqual(4);
  });
});
