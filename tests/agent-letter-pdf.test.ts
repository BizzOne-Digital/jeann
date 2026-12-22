import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { agentInvitationLetterPdf } from "@/lib/invitations/agent-letter-pdf";

describe("agent invitation letter PDF", () => {
  it("builds a valid PDF with the letter", async () => {
    const buf = await agentInvitationLetterPdf({ firstName: "Test", lastName: "Agent", companyAddress: "1 Main St, Toronto ON" });
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    const pdf = await PDFDocument.load(buf);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(pdf.getPageCount()).toBeLessThanOrEqual(2);
  });
});
