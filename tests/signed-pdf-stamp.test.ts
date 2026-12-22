import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildSignedPdf } from "@/lib/end-buyer/sign";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe("signed PSA with a company stamp", () => {
  it("adds the signature page with signature and stamp to the original PSA", async () => {
    const orig = await PDFDocument.create();
    orig.addPage([595, 842]);
    const original = Buffer.from(await orig.save());
    const out = await buildSignedPdf({
      original, originalChecksum: "abc", documentTitle: "PSA", orderNumber: "X-1", signatoryName: "A Director",
      signature: PNG, signatureKind: "png", stamp: { image: PNG, kind: "png" }, signedAt: new Date(),
    });
    const pdf = await PDFDocument.load(out);
    expect(pdf.getPageCount()).toBe(2);
  });
});
