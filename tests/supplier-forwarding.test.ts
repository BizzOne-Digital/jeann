import { describe, expect, it } from "vitest";
import { rankSuppliers } from "@/lib/transactions/supplier-forwarding";

const suppliers = [
  { id: "s1", legalName: "Zeta Oils", country: "BR", suppliedProductIds: ["p-oil"] },
  { id: "s2", legalName: "Alpha Sugar", country: "BR", suppliedProductIds: ["p-sugar"] },
  { id: "s3", legalName: "Beta Oils", country: "ID", suppliedProductIds: ["p-oil", "p-sugar"] },
  { id: "s4", legalName: "Gamma General", country: "MY" },
];

describe("verified suppliers for an order", () => {
  it("lists the suppliers of the ordered product first, in name order", () => {
    const out = rankSuppliers(suppliers, "p-oil");
    expect(out.map((s) => s.id)).toEqual(["s3", "s1", "s2", "s4"]);
    expect(out.filter((s) => s.suppliesProduct).map((s) => s.id)).toEqual(["s3", "s1"]);
  });

  it("still lists every verified supplier when none supplies the product", () => {
    const out = rankSuppliers(suppliers, "p-other");
    expect(out).toHaveLength(4);
    expect(out.some((s) => s.suppliesProduct)).toBe(false);
  });

  it("lists every supplier by name when the order has no product", () => {
    const out = rankSuppliers(suppliers, undefined);
    expect(out.map((s) => s.legalName)).toEqual(["Alpha Sugar", "Beta Oils", "Gamma General", "Zeta Oils"]);
    expect(out.every((s) => !s.suppliesProduct)).toBe(true);
  });
});
