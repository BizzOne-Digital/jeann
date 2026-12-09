import { BUYER_WORKFLOW_STEPS } from "@/lib/workflows/transitions";

/**
 * The trade procedure of the SCO or FCO. It is the workflow itself: the same eight steps, in the same words, as
 * stage 1 of the transaction (buyer portal), so the buyer reads every step of the transaction before accepting the
 * offer. It is generated from the workflow, so the two can never drift apart.
 */
export function tradeProcedureLines(): string[] {
  return BUYER_WORKFLOW_STEPS.map((s) => s.order + ". " + s.title + ".");
}

/**
 * Where amendment fees are stated: in the SCO and the FCO, and not on the portal screens. An amendment can be made even
 * after the PSA is signed when it is within Finekarts' power. Once the PSA process has reached the bank, every
 * amendment is at the buyer's cost.
 */
export const AMENDMENTS_AND_FEES_TEXT =
  "The buyer may request an amendment, including after the PSA is signed, where it is within the power of Finekarts to make it. " +
  "Once the PSA process has reached the bank, every amendment is at the buyer's cost. " +
  "If the buyer submits a Letter of Credit that does not match the PSA, an amendment fee set by the bank applies and is added to the total cost of the amended PSA. " +
  "If the Letter of Credit matches the PSA, no amendment fee is due.";
