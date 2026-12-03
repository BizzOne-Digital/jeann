import { describe, expect, it } from "vitest";
import { COST_LINES, DEFAULT_COST_PARAMS, computeCostSchedule } from "@/lib/transactions/cost-schedule";

describe("the cost schedule follows the client's sheet (v4)", () => {
  it("has the 29 lines of the sheet with unique codes, including the three agent fees", () => {
    expect(COST_LINES).toHaveLength(29);
    expect(new Set(COST_LINES.map((l) => l.code)).size).toBe(29);
    expect(COST_LINES.filter((l) => l.category === "Agent Services").map((l) => l.code)).toEqual(["AGT-01", "AGT-02", "AGT-03"]);
  });

  it("gives the same totals as the sheet with its own starting values (5 containers x 21 MT, supplier logistics)", () => {
    const r = computeCostSchedule(DEFAULT_COST_PARAMS);
    expect(r.volumeAllMt).toBe(105);
    expect(r.totalPerTxn).toBe(123800);
    expect(r.totalEntire).toBe(123800);
    expect(r.perMt).toBeCloseTo(1179.05, 2);
    expect(r.byCategory.find((c) => c.category === "Agent Services")?.entire).toBe(840);
    expect(r.byCategory.find((c) => c.category === "Bank & LC")?.entire).toBe(945);
    expect(r.byCategory.find((c) => c.category === "Inspection")?.entire).toBe(2800);
  });

  it("switching the logistics controller to own swaps the CIF package for the FOB package, freight and insurance", () => {
    const supplier = computeCostSchedule(DEFAULT_COST_PARAMS);
    const own = computeCostSchedule({ ...DEFAULT_COST_PARAMS, logisticsController: "own" });
    const sel = (r: typeof own, code: string) => r.lines.find((l) => l.code === code)?.selected;
    expect(sel(supplier, "LOG-CIF")).toBe(true);
    expect(sel(own, "LOG-CIF")).toBe(false);
    for (const code of ["LOG-FOB", "LOG-01", "LOG-02", "LOG-03", "RSK-01"]) expect(sel(own, code)).toBe(true);
  });

  it("only the ticked services count, and a transaction can change the rate or the tick", () => {
    const r = computeCostSchedule(DEFAULT_COST_PARAMS, [
      { code: "AGT-01", unitFee: 10 },
      { code: "AGT-02", selected: true },
      { code: "BNK-01", qty: 3 },
      { code: "PRD-01", selected: false },
    ]);
    const get = (code: string) => r.lines.find((l) => l.code === code)!;
    expect(get("AGT-01").perTxn).toBe(1050);
    expect(get("AGT-02").perTxn).toBe(525);
    expect(get("BNK-01").perTxn).toBe(135);
    expect(get("PRD-01").perTxn).toBe(0);
    expect(r.totalPerTxn).toBe(123800 - 105000 + (1050 - 840) + 525 + (135 - 90));
  });

  it("several transactions multiply the per-transaction cost", () => {
    const r = computeCostSchedule({ ...DEFAULT_COST_PARAMS, numberOfTransactions: 3 });
    expect(r.totalPerTxn).toBe(123800);
    expect(r.totalEntire).toBe(371400);
    expect(r.volumeAllMt).toBe(315);
  });
});
