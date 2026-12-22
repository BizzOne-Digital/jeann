import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { ensureAgentNumber } from "@/lib/agents/agent-number";

/**
 * Admin-only traceable order number (client, 2026-12-22): the normal order number followed by four digits for the agent, four for
 * the broker and four for the buyer, for example RPO-CIF-000027-26-FB-0093-0000-0012. 0000 means there is no agent or broker.
 * Only admin sees it. Every portal, every official document and every bank reference keeps the normal order number, so no party
 * can identify another. The digits are fixed when the order is created and never change.
 */
export const NO_PARTY = "0000";

const four = (n: number) => String(n).padStart(4, "0");

/** The four digits of an Agent ID such as AG-000093, or null when it does not fit in four digits. */
export function agentDigits(agentNumber: string | null | undefined): string | null {
  if (!agentNumber) return NO_PARTY;
  const n = Number(agentNumber.replace(/\D/g, ""));
  return Number.isInteger(n) && n >= 1 && n <= 9999 ? four(n) : null;
}

export function traceNumberOf(base: string, digits: string): string {
  return `${base}-${digits}`;
}

/** Four-digit code of a broker or buyer organization, given the first time it is needed. Never reused. */
export async function ensurePartyCode(organizationId: string | Types.ObjectId | null | undefined): Promise<string | null> {
  if (!organizationId) return NO_PARTY;
  await tryConnectMongo();
  const { Organization, TransactionCounter } = await import("@/models");
  const org = await Organization.findById(organizationId).select("type partyCode").lean();
  if (!org) return null;
  if (org.partyCode) return org.partyCode;
  const side = org.type === "broker" ? "BR" : org.type === "buyer" ? "BY" : null;
  if (!side) return null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const counter = await TransactionCounter.findOneAndUpdate({ year: 0, side }, { $inc: { sequence: 1 } }, { upsert: true, new: true });
    if (counter.sequence > 9999) return null;
    const code = four(counter.sequence);
    try {
      const res = await Organization.updateOne({ _id: org._id, $or: [{ partyCode: null }, { partyCode: { $exists: false } }] }, { $set: { partyCode: code } });
      if (res.modifiedCount === 1) return code;
      return (await Organization.findById(org._id).select("partyCode").lean())?.partyCode ?? null;
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  return null;
}

/** The broker organization behind an order that came in through a broker deal, or null. */
export async function brokerOrgOfRequest(pr: { agentDealId?: unknown } | null | undefined): Promise<Types.ObjectId | null> {
  if (!pr?.agentDealId) return null;
  await tryConnectMongo();
  const { AgentDeal } = await import("@/models");
  const deal = await AgentDeal.findById(pr.agentDealId).select("agentOrganizationId channel").lean();
  return deal && deal.channel === "broker" ? (deal.agentOrganizationId as Types.ObjectId) : null;
}

/** "AAAA-BBBB-UUUU" for an order, or null if a party cannot be given a code (the order is then simply not traced). */
export async function traceDigitsFor(input: { agentOrganizationId?: unknown; brokerOrganizationId?: unknown; buyerOrganizationId: unknown }): Promise<string | null> {
  const agentNumber = input.agentOrganizationId ? await ensureAgentNumber(String(input.agentOrganizationId)) : null;
  const a = agentDigits(agentNumber);
  const b = input.brokerOrganizationId ? await ensurePartyCode(String(input.brokerOrganizationId)) : NO_PARTY;
  const u = await ensurePartyCode(String(input.buyerOrganizationId));
  if (!a || !b || !u) return null;
  return `${a}-${b}-${u}`;
}
