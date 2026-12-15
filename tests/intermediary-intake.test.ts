import { describe, expect, it } from "vitest";
import { dealStatusForAction } from "@/lib/transactions/intermediary-intake";

describe("what the agent or broker sees follows the desk's decision", () => {
  it("maps each desk action to the status of the submission", () => {
    expect(dealStatusForAction("qualify")).toBe("under_review");
    expect(dealStatusForAction("convert")).toBe("accepted");
    expect(dealStatusForAction("decline")).toBe("declined");
    expect(dealStatusForAction("spam")).toBe("declined");
    expect(dealStatusForAction("more_info")).toBe("more_information_required");
  });

  it("leaves the status alone for an unknown action", () => {
    expect(dealStatusForAction("something_else")).toBeUndefined();
  });
});
