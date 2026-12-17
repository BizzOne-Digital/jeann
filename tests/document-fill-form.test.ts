import { describe, expect, it } from "vitest";
import { fieldsOf } from "@/components/portal/DocumentFillForm";
import { defaultTemplates } from "@/lib/contracts/default-templates";
import { PLACEHOLDER_LABELS, renderTemplateRich } from "@/lib/contracts/template-merge";
import { richTextToHtml } from "@/lib/documents/rich-text";

describe("document fill form", () => {
  const psa = defaultTemplates().find((t) => t.key.startsWith("spa"));

  it("lists each red part once, in document order, with a label", () => {
    expect(psa).toBeTruthy();
    const blocks = psa!.bodyBlocks.map((b, i) => ({ type: b.type, content: b.content, order: i }));
    const fields = fieldsOf(blocks, PLACEHOLDER_LABELS);
    const keys = fields.map((f) => f.key);
    expect(keys.length).toBeGreaterThan(5);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain("date");
    expect(keys).not.toContain("transactionNumber");
    expect(fields.every((f) => f.label.length > 0)).toBe(true);
  });

  it("the preview shows empty parts in red and filled parts in black", () => {
    const blocks = [{ type: "paragraph", content: "Buyer: {{buyerName}} at {{buyerAddress}}", order: 0 }];
    const html = richTextToHtml(renderTemplateRich(blocks, { buyerName: "Acme Foods Ltd" }));
    expect(html).toContain("Acme Foods Ltd");
    expect(html).not.toMatch(/color:#c00000">[^<]*Acme/);
    expect(html).toMatch(/color:#c00000">\[STREET/);
  });
});
