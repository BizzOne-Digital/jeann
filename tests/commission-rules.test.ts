import { describe, expect, it } from "vitest";
import { BASE_RATE_PER_MT, CAP_PER_MT, deliveryAmount, validateRate } from "@/lib/commission/rules";

describe("commission rules", () => {
  it("uses the base rate and cap Jean set", () => {
    expect(BASE_RATE_PER_MT).toBe(1);
    expect(CAP_PER_MT).toBe(5);
  });
  it("accepts rates from above zero up to the cap", () => {
    expect(validateRate(1)).toBeNull();
    expect(validateRate(2.5)).toBeNull();
    expect(validateRate(5)).toBeNull();
  });
  it("refuses zero, negative, above the cap and odd decimals", () => {
    expect(validateRate(0)).toMatch(/more than zero/);
    expect(validateRate(-1)).toMatch(/more than zero/);
    expect(validateRate(5.01)).toMatch(/cap/);
    expect(validateRate(1.234)).toMatch(/two decimals/);
    expect(validateRate(Number.NaN)).toMatch(/more than zero/);
  });
  it("pays the rate times the discharged tons, to the cent", () => {
    expect(deliveryAmount(1, 20000)).toBe(20000);
    expect(deliveryAmount(1.5, 9800)).toBe(14700);
    expect(deliveryAmount(1.25, 333.333)).toBe(416.67);
  });
});
