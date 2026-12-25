/**
 * Starting values for the commission rules (per metric ton). Managers can change them in the admin; these apply until they do.
 */
export const BASE_RATE_PER_MT = 1;
export const CAP_PER_MT = 5;
export const COMMISSION_CURRENCIES = ["USD", "CAD"] as const;
export type CommissionCurrency = (typeof COMMISSION_CURRENCIES)[number];

/** Commission is stated and paid in the currency of the contract: USD outside Canada, CAD within Canada. */
export function validateRate(rate: number, cap: number = CAP_PER_MT): string | null {
  if (!Number.isFinite(rate) || rate <= 0) return "The rate per metric ton must be more than zero.";
  if (Math.round(rate * 100) !== rate * 100 && Math.abs(Math.round(rate * 100) - rate * 100) > 1e-6) {
    return "Use at most two decimals for the rate.";
  }
  if (rate > cap) return `The rate cannot be more than the cap of ${cap.toFixed(2)} per metric ton.`;
  return null;
}

/** Amount for one delivery: rate x net metric tons actually discharged, rounded to cents. */
export function deliveryAmount(ratePerMt: number, dischargedMt: number): number {
  return Math.round(ratePerMt * dischargedMt * 100) / 100;
}

/** What a manager may set as the base rate and the cap. */
export function validateRules(base: number, cap: number): string | null {
  if (!Number.isFinite(base) || !Number.isFinite(cap) || base <= 0 || cap <= 0) return "Enter amounts above zero.";
  if (base > cap) return "The base rate cannot be more than the cap.";
  if (cap > 1000) return "The cap looks too high. Check the amount.";
  return null;
}
