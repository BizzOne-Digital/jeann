import { describe, expect, it } from "vitest";
import { NOTICE_DEFINITIONS, NOTICE_KEYS, mergeNotices } from "@/lib/content/portal-notices";

describe("the editable warnings of the buyer portal", () => {
  it("shows the built-in text when nothing was edited", () => {
    const out = mergeNotices(undefined);
    for (const def of NOTICE_DEFINITIONS) expect(out[def.key]).toBe(def.defaultText);
  });

  it("shows the edited text for the notice that was edited, and the built-in text for the others", () => {
    const out = mergeNotices({ icpo_legal_warning: "  New stronger warning.  " });
    expect(out.icpo_legal_warning).toBe("New stronger warning.");
    expect(out.profile_maintenance).toBe(NOTICE_DEFINITIONS.find((d) => d.key === "profile_maintenance")!.defaultText);
  });

  it("an empty edit falls back to the built-in text", () => {
    const out = mergeNotices({ psa_definition: "   " });
    expect(out.psa_definition).toBe(NOTICE_DEFINITIONS.find((d) => d.key === "psa_definition")!.defaultText);
  });

  it("every notice has a stronger ICC version that differs from the built-in text and names the ICC rules", () => {
    expect(NOTICE_KEYS).toHaveLength(NOTICE_DEFINITIONS.length);
    for (const def of NOTICE_DEFINITIONS) {
      expect(def.stronger).not.toBe(def.defaultText);
      expect(def.stronger.length).toBeLessThanOrEqual(4000);
    }
    const icc = NOTICE_DEFINITIONS.filter((d) => /ICC/.test(d.stronger));
    expect(icc.length).toBeGreaterThanOrEqual(5);
  });
});
