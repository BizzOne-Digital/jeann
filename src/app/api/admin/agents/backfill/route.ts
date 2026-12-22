import { NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { agentOfRequest, ensureAgentNumber } from "@/lib/agents/agent-number";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const runtime = "nodejs";

/**
 * One-time catch-up for agents and orders that existed before Agent IDs: gives every agent organization an Agent ID and tags
 * every order that came in through an agent deal. Safe to run again; it changes nothing that is already tagged.
 */
export async function POST() {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    await tryConnectMongo();
    const { Organization, PurchaseRequest, Transaction } = await import("@/models");

    let agents = 0;
    for (const org of await Organization.find({ type: "agent", deletedAt: null }).select("_id agentNumber").lean()) {
      if (!org.agentNumber && (await ensureAgentNumber(org._id))) agents++;
    }
    let orders = 0;
    const requests = await PurchaseRequest.find({ agentDealId: { $exists: true }, convertedTransactionId: { $exists: true } })
      .select("agentDealId convertedTransactionId")
      .lean();
    for (const r of requests) {
      const agent = await agentOfRequest(r);
      if (!agent) continue;
      const res = await Transaction.updateOne(
        { _id: r.convertedTransactionId, agentNumber: { $exists: false } },
        { $set: { agentOrganizationId: agent.agentOrganizationId, agentNumber: agent.agentNumber } },
      );
      orders += res.modifiedCount;
    }
    await writeAuditEvent({
      action: "agent.backfill",
      targetType: "organization",
      actorUserId: auth.ctx.userId,
      result: "success",
      metadata: { agentsNumbered: agents, ordersTagged: orders },
    });
    return NextResponse.json({ ok: true, agentsNumbered: agents, ordersTagged: orders });
  } catch (error) {
    return handleApiError(error);
  }
}
