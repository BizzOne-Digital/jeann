import { describe, expect, it } from "vitest";
import { effectiveStatus } from "@/lib/documents/verification";

describe("document verification status", () => {
  it("a document that was only received is RECEIVED, never verified", () => {
    expect(effectiveStatus({ workflowStatus: "sent" })).toBe("RECEIVED");
    expect(effectiveStatus({ workflowStatus: "signed", verification: null })).toBe("RECEIVED");
  });
  it("shows what a reviewer set", () => {
    expect(effectiveStatus({ verification: { status: "SOURCE_VERIFIED" } })).toBe("SOURCE_VERIFIED");
    expect(effectiveStatus({ verification: { status: "REJECTED" } })).toBe("REJECTED");
  });
  it("a verified document past its expiry date is EXPIRED, and a replaced one is SUPERSEDED", () => {
    const now = new Date("2026-06-01");
    expect(effectiveStatus({ verification: { status: "SOURCE_VERIFIED", expiryDate: "2026-01-01" } }, now)).toBe("EXPIRED");
    expect(effectiveStatus({ verification: { status: "SOURCE_VERIFIED", expiryDate: "2027-01-01" } }, now)).toBe("SOURCE_VERIFIED");
    expect(effectiveStatus({ workflowStatus: "superseded", verification: { status: "SOURCE_VERIFIED" } })).toBe("SUPERSEDED");
  });
});
