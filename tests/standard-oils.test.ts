import { describe, expect, it } from "vitest";
import { Product } from "@/models/Product";
import { standardOilProducts } from "@/lib/products/standard-oils";
import { adminProductSchema } from "@/lib/admin/product-validation";

describe("product codes", () => {
  it("the product model keeps the code (it used to be dropped when saving)", () => {
    expect(Product.schema.path("code")).toBeDefined();
    expect(Product.schema.path("hsCode")).toBeDefined();
  });

  it("the standard oil list has 16 products with unique slugs and unique codes", () => {
    const list = standardOilProducts();
    expect(list).toHaveLength(16);
    expect(new Set(list.map((p) => p.code)).size).toBe(16);
    expect(new Set(list.map((p) => p.slug)).size).toBe(16);
  });

  it("every standard code is accepted by the admin product form and carries the client's headings", () => {
    const list = standardOilProducts();
    for (const p of list) expect(adminProductSchema.shape.code.safeParse(p.code).success).toBe(true);
    expect(list.find((p) => p.code === "CPO")?.hsCode).toBe("1511.10");
    expect(list.find((p) => p.code === "RPO")?.hsCode).toBe("1511.90");
    expect(list.find((p) => p.code === "CCSO")?.hsCode).toBe("1512.21");
  });
});
