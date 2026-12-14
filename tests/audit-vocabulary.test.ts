import { describe, expect, it } from "vitest";
import { AUDIT_EVENT_VOCABULARY, eventTypeOf } from "@/lib/audit/vocabulary";

describe("audit event vocabulary", () => {
  it("maps known actions to the controlled names and the rest to ACTIVITY_RECORDED", () => {
    expect(eventTypeOf("document.uploaded")).toBe("DOCUMENT_UPLOADED");
    expect(eventTypeOf("workflow.step_override")).toBe("TRANSACTION_STAGE_CHANGED");
    expect(eventTypeOf("audit.export_generated")).toBe("EXPORT_GENERATED");
    expect(eventTypeOf("something.invented")).toBe("ACTIVITY_RECORDED");
  });
  it("only ever returns a name from the controlled list", () => {
    for (const a of ["buyer_request.convert", "file.download", "payment.verified", "invitation.revoked", "login.failed", "x.y"]) {
      const t = eventTypeOf(a);
      expect(t === "ACTIVITY_RECORDED" || (AUDIT_EVENT_VOCABULARY as readonly string[]).includes(t)).toBe(true);
    }
  });
  it("has no duplicate names", () => {
    expect(new Set(AUDIT_EVENT_VOCABULARY).size).toBe(AUDIT_EVENT_VOCABULARY.length);
  });
});
