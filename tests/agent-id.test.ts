import { describe, expect, it } from "vitest";
import { formatAgentNumber } from "@/lib/agents/agent-number";
import { agentInvitationLetter } from "@/lib/invitations/agent-letter";

describe("Agent ID", () => {
  it("is AG- followed by six digits", () => {
    expect(formatAgentNumber(1)).toBe("AG-000001");
    expect(formatAgentNumber(12)).toBe("AG-000012");
    expect(formatAgentNumber(123456)).toBe("AG-123456");
  });
});

describe("Agent invitation letter", () => {
  const letter = agentInvitationLetter({ firstName: "Alishba", lastName: "Iqbal", companyAddress: "Mississauga ON", date: new Date("2026-12-21T12:00:00Z") });

  it("is addressed to the agent and carries the agent's company address", () => {
    expect(letter).toContain("Dear Alishba Iqbal,");
    expect(letter).toContain("Mississauga ON");
    expect(letter).toContain("December 21, 2026");
  });

  it("carries Finekarts' own wording and signature block", () => {
    expect(letter).toContain("Authorized Commodity Trade Agent");
    expect(letter).toContain("Irrevocable Master Fee Protection Agreement (IMFPA)");
    expect(letter).toContain("Jean J. Joseph");
    expect(letter).toContain("info@finekarts.com");
  });

  it("has no empty placeholders left in it", () => {
    expect(letter).not.toMatch(/\{\{|\[Address|undefined/);
  });
});
