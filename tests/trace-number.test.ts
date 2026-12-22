import { describe, expect, it } from "vitest";
import { agentDigits, traceNumberOf, NO_PARTY } from "@/lib/trace/trace-number";

describe("admin trace number", () => {
  it("takes four digits from the Agent ID", () => {
    expect(agentDigits("AG-000093")).toBe("0093");
    expect(agentDigits("AG-009999")).toBe("9999");
    expect(agentDigits(null)).toBe(NO_PARTY);
  });
  it("does not fit an Agent ID above 9999 in four digits", () => {
    expect(agentDigits("AG-010000")).toBeNull();
  });
  it("adds the digits after the normal order number", () => {
    expect(traceNumberOf("RPO-CIF-000027-26-FB", "0093-0000-0012")).toBe("RPO-CIF-000027-26-FB-0093-0000-0012");
  });
});
