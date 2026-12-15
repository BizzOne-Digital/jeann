import { describe, expect, it } from "vitest";
import { requiredTermsKeysFor } from "@/lib/onboarding/status";

describe("which terms an organization must accept to finish onboarding", () => {
  it("a buyer accepts the buyer terms, the privacy notice and the confidentiality agreement, not the supplier terms", () => {
    const keys = requiredTermsKeysFor("buyer");
    expect(keys).toEqual(["buyer_portal_terms", "privacy_notice", "confidentiality_agreement"]);
    expect(keys).not.toContain("supplier_portal_terms");
  });

  it("a supplier accepts the supplier terms, not the buyer terms", () => {
    const keys = requiredTermsKeysFor("supplier");
    expect(keys).toContain("supplier_portal_terms");
    expect(keys).not.toContain("buyer_portal_terms");
  });

  it("other organization types keep the earlier rule", () => {
    expect(requiredTermsKeysFor("finekarts")).toBeNull();
    expect(requiredTermsKeysFor(undefined)).toBeNull();
  });
});

describe("only the newest version of each terms document has to be accepted", () => {
  it("keeps the highest version per key", async () => {
    const { latestVersionPerKey } = await import("@/lib/onboarding/status");
    const out = latestVersionPerKey([
      { key: "confidentiality_agreement", version: 1 },
      { key: "confidentiality_agreement", version: 3 },
      { key: "privacy_notice", version: 1 },
      { key: "confidentiality_agreement", version: 2 },
    ]);
    expect(out).toHaveLength(2);
    expect(out.find((d) => d.key === "confidentiality_agreement")?.version).toBe(3);
    expect(out.find((d) => d.key === "privacy_notice")?.version).toBe(1);
  });
});
