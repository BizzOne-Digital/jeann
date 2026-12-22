import { NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { agentOfRequest } from "@/lib/agents/agent-number";
import { brokerOrgOfRequest, traceDigitsFor } from "@/lib/trace/trace-number";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const runtime = "nodejs";

/**
 * One-time catch-up: gives every existing order its admin-only traceable number. Buyer orders first (agent, broker and buyer
 * digits), then each supplier order copies the digits of the buyer order it is linked to. Safe to run again: orders that
 * already have digits are left as they are.
 */
export async function POST() {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    await tryConnectMongo();
    const { Transaction, PurchaseRequest } = await import("@/models");
    let buyerOrders = 0;
    let supplierOrders = 0;
    let skipped = 0;
    for (const tx of await Transaction.find({ side: "buyer", deletedAt: null, traceDigits: { $exists: false } }).select("transactionNumber organizationId agentOrganizationId").lean()) {
      const pr = await PurchaseRequest.findOne({ convertedTransactionId: tx._id }).select("agentDealId").lean();
      const agent = tx.agentOrganizationId ? { agentOrganizationId: tx.agentOrganizationId } : await agentOfRequest(pr);
      const digits = await traceDigitsFor({ agentOrganizationId: agent?.agentOrganizationId, brokerOrganizationId: await brokerOrgOfRequest(pr), buyerOrganizationId: tx.organizationId });
      if (!digits) { skipped++; continue; }
      await Transaction.updateOne({ _id: tx._id }, { $set: { traceDigits: digits, traceNumber: `${tx.transactionNumber}-${digits}` } });
      buyerOrders++;
    }
    for (const tx of await Transaction.find({ side: "supplier", deletedAt: null, traceDigits: { $exists: false }, linkedTransactionId: { $exists: true } }).select("transactionNumber linkedTransactionId").lean()) {
      const buyer = await Transaction.findById(tx.linkedTransactionId).select("traceDigits").lean();
      if (!buyer?.traceDigits) { skipped++; continue; }
      await Transaction.updateOne({ _id: tx._id }, { $set: { traceDigits: buyer.traceDigits, traceNumber: `${tx.transactionNumber}-${buyer.traceDigits}` } });
      supplierOrders++;
    }
    await writeAuditEvent({ action: "trace.backfill", targetType: "transaction", actorUserId: auth.ctx.userId, result: "success", metadata: { buyerOrders, supplierOrders, skipped } });
    return NextResponse.json({ ok: true, buyerOrders, supplierOrders, skipped });
  } catch (error) {
    return handleApiError(error);
  }
}
