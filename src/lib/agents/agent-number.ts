import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";

/**
 * Every agent account has an Agent ID number (client, 2026-12-22) so each agent's orders can be told apart and never mixed.
 * Format AG-000001. One counter, never reused. The order numbers themselves are unchanged: the Agent ID is a label on the order.
 */
export function formatAgentNumber(sequence: number): string {
  return "AG-" + String(sequence).padStart(6, "0");
}

async function allocateAgentNumber(): Promise<string> {
  const { TransactionCounter } = await import("@/models");
  const counter = await TransactionCounter.findOneAndUpdate({ year: 0, side: "AG" }, { $inc: { sequence: 1 } }, { upsert: true, new: true });
  return formatAgentNumber(counter.sequence);
}

/** Gives an agent organization its Agent ID when it has none yet, and returns it. Does nothing for any other kind of organization. */
export async function ensureAgentNumber(organizationId: string | Types.ObjectId): Promise<string | null> {
  await tryConnectMongo();
  const { Organization } = await import("@/models");
  const org = await Organization.findById(organizationId).select("type agentNumber").lean();
  if (!org || org.type !== "agent") return null;
  if (org.agentNumber) return org.agentNumber;
  // A number is never reused. If another number was stored in the meantime (or this one is somehow taken), try the next one.
  for (let attempt = 0; attempt < 5; attempt++) {
    const number = await allocateAgentNumber();
    try {
      // Only the first writer wins; a concurrent caller reads the number that was stored.
      const res = await Organization.updateOne({ _id: org._id, $or: [{ agentNumber: null }, { agentNumber: { $exists: false } }] }, { $set: { agentNumber: number } });
      if (res.modifiedCount === 1) return number;
      return (await Organization.findById(org._id).select("agentNumber").lean())?.agentNumber ?? null;
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  throw new Error("Unable to allocate an Agent ID");
}

/** The agent organization and Agent ID behind an order that came in through an agent deal, or null. */
export async function agentOfRequest(purchaseRequest: { agentDealId?: unknown } | null | undefined) {
  if (!purchaseRequest?.agentDealId) return null;
  await tryConnectMongo();
  const { AgentDeal } = await import("@/models");
  const deal = await AgentDeal.findById(purchaseRequest.agentDealId).select("agentOrganizationId channel").lean();
  if (!deal || deal.channel !== "agent") return null;
  const agentNumber = await ensureAgentNumber(deal.agentOrganizationId);
  return agentNumber ? { agentOrganizationId: deal.agentOrganizationId, agentNumber } : null;
}
