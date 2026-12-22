import { describe, expect, it } from "vitest";
import {
  PRODUCT_ORDER_NUMBER,
  formatProductOrderNumber,
  parseProductOrderNumber,
  withIncoterm,
} from "@/lib/transactions/number";

describe("order numbers with a product code", () => {
  it("formats like the client's example", () => {
    expect(formatProductOrderNumber("rso", "CIF", 778423, 2026)).toBe("RSO-CIF-778423-26-FB");
    expect(formatProductOrderNumber("CPO", "fob", 12, 2027)).toBe("CPO-FOB-000012-27-FB");
    expect(formatProductOrderNumber("ICU", "CIF", 5, 2026, "FS")).toBe("ICU-CIF-000005-26-FS");
    expect(formatProductOrderNumber("RPO", "CIF", 5, 2026, null)).toBe("RPO-CIF-000005-26");
  });

  it("parses the code, Incoterm, sequence and year", () => {
    expect(parseProductOrderNumber("RSPO-CIF-000123-26")).toEqual({ code: "RSPO", incoterm: "CIF", sequence: 123, year: 2026 });
    expect(parseProductOrderNumber("RPO-CIF-000123-26-FB")).toEqual({ code: "RPO", incoterm: "CIF", sequence: 123, year: 2026, stage: "FB" });
    expect(parseProductOrderNumber("RPO-CIF-000123-26-FS")?.stage).toBe("FS");
    expect(parseProductOrderNumber("FK-S-2026-000001")).toBeNull();
    expect(PRODUCT_ORDER_NUMBER.test("BR-2026-ABC123")).toBe(false);
  });

  it("changes only the Incoterm part", () => {
    expect(withIncoterm("RSO-CIF-778423-26", "FOB")).toBe("RSO-FOB-778423-26");
    expect(withIncoterm("RSO-CIF-778423-26-FB", "FOB")).toBe("RSO-FOB-778423-26-FB");
    expect(withIncoterm("FK-S-2026-000001", "FOB")).toBe("FK-S-2026-000001");
  });
});

describe("order numbers with the month (from December 2026)", () => {
  it("adds the month after the year", () => {
    expect(formatProductOrderNumber("RPO", "CIF", 27, 2026, "FB", 12)).toBe("RPO-CIF-000027-2612-FB");
    expect(formatProductOrderNumber("RPO", "FOB", 27, 2026, "FB", 1)).toBe("RPO-FOB-000027-2601-FB");
    expect(formatProductOrderNumber("RPO", "CIF", 27, 2026, "FS", 12)).toBe("RPO-CIF-000027-2612-FS");
  });
  it("parses the month and still parses the old numbers without one", () => {
    expect(parseProductOrderNumber("RPO-CIF-000027-2612-FB")).toEqual({ code: "RPO", incoterm: "CIF", sequence: 27, year: 2026, month: 12, stage: "FB" });
    expect(parseProductOrderNumber("RPO-CIF-000027-26-FB")?.month).toBeUndefined();
    expect(parseProductOrderNumber("RPO-CIF-000027-2613-FB")).toBeNull();
    expect(parseProductOrderNumber("RPO-CIF-000027-2600-FB")).toBeNull();
  });
  it("a FOB change keeps the month and the stage", () => {
    expect(withIncoterm("RPO-CIF-000027-2612-FB", "FOB")).toBe("RPO-FOB-000027-2612-FB");
    expect(withIncoterm("RPO-CIF-000027-26-FB", "FOB")).toBe("RPO-FOB-000027-26-FB");
  });
});
