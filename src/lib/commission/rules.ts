/** Commission rules set by Finekarts for agents and brokers (per metric ton). Changing them is a manager decision. */
export const BASE_RATE_PER_MT = 1;
export const CAP_PER_MT = 5;
export const COMMISSION_CURRENCIES = ["USD", "CAD"] as const;
export type CommissionCurrency = (typeof COMMISSION_CURRENCIES)[number];

/** Commission is stated and paid in the currency of the contract: USD outside Canada, CAD within Canada. */
export function validateRate(rate: number): string | null {
  if (!Number.isFinite(rate) || rate <= 0) return "The rate per metric ton must be more than zero.";
  if (Math.round(rate * 100) !== rate * 100 && Math.abs(Math.round(rate * 100) - rate * 100) > 1e-6) {
    return "Use at most two decimals for the rate.";
  }
  if (rate > CAP_PER_MT) return `The rate cannot be more than the cap of ${CAP_PER_MT.toFixed(2)} per metric ton.`;
  return null;
}

/** Amount for one delivery: rate x net metric tons actually discharged, rounded to cents. */
export function deliveryAmount(ratePerMt: number, dischargedMt: number): number {
  return Math.round(ratePerMt * dischargedMt * 100) / 100;
}
