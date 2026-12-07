import { Types } from "mongoose";
import { ForbiddenError } from "@/lib/auth/errors";
import { getAuthContext } from "@/lib/auth/auth-context";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { WORKFLOW_STATUS_LABELS } from "@/lib/transactions/workflow";

/**
 * An agent represents one principal, the end buyer, and passes documents between Finekarts and that buyer.
 * (A broker is neutral and is not a party to the contract, so a broker never gets this.)
 *
 * The order of an agent's deal lives in the agent's own waiting buyer account. The agent can open only the orders
 * that come from deals the agent's own organization submitted, never the account of a registered buyer.
 */
async function agentOrganizationId(userId: string): Promise<string | null> {
  const ctx = await getAuthContext(userId);
  if (!ctx) return null;
  const m = ctx.memberships.find(
    (x) => x.status === "active" && x.roles.some((r) => r === "agent_org_admin" || r === "agent_member"),
  );
  return m?.organizationId ?? null;
}

/** The deal ids of this agent organization. */
async function agentDealIds(agentOrgId: string) {
  const { AgentDeal } = await import("@/models");
  const deals = await AgentDeal.find({ agentOrganizationId: new Types.ObjectId(agentOrgId), channel: "agent" }).select("_id").lean();
  return deals.map((d) => d._id);
}

/** True when this agent submitted a deal whose order lives in that buyer account. Used when a file is served. */
export async function agentActsForOrganization(userId: string, organizationId: string): Promise<boolean> {
  await tryConnectMongo();
  const agentOrg = await agentOrganizationId(userId);
  if (!agentOrg) return false;
  const ids = await agentDealIds(agentOrg);
  if (ids.length === 0) return false;
  const { PurchaseRequest } = await import("@/models");
  const found = await PurchaseRequest.exists({ agentDealId: { $in: ids }, organizationId: new Types.ObjectId(organizationId) });
  return Boolean(found);
}

/** Loads one order of this agent's own deals, or refuses. */
export async function loadAgentOrder(userId: string, transactionId: string) {
  await tryConnectMongo();
  if (!Types.ObjectId.isValid(transactionId)) throw new ForbiddenError("Order not found");
  const agentOrg = await agentOrganizationId(userId);
  if (!agentOrg) throw new ForbiddenError("Agent organization membership required");
  const ids = await agentDealIds(agentOrg);
  const { PurchaseRequest, Transaction } = await import("@/models");
  const request = ids.length
    ? await PurchaseRequest.findOne({ agentDealId: { $in: ids }, convertedTransactionId: new Types.ObjectId(transactionId) })
        .select("organizationId agentDealId")
        .lean()
    : null;
  if (!request) throw new ForbiddenError("Order not found");
  const tx = await Transaction.findOne({
    _id: transactionId,
    organizationId: request.organizationId,
    side: "buyer",
    deletedAt: null,
  }).lean();
  if (!tx) throw new ForbiddenError("Order not found");
  return { tx, agentOrganizationId: agentOrg };
}

/** What the agent sees of the order: the stage, the steps and the documents the buyer side sees. Nothing internal. */
export async function agentOrderView(tx: { _id: unknown; transactionNumber?: string; workflowStatus?: string; currentStepKey?: string }) {
  const { WorkflowStep, Document } = await import("@/models");
  const steps = await WorkflowStep.find({ transactionId: tx._id }).sort({ order: 1 }).lean();
  const documents = await Document.find({ transactionId: tx._id, deletedAt: null, buyerVisible: true, internalOnly: { $ne: true } })
    .sort({ createdAt: -1 })
    .lean();
  return {
    transaction: {
      id: String(tx._id),
      transactionNumber: tx.transactionNumber,
      workflowLabel: WORKFLOW_STATUS_LABELS[tx.workflowStatus as keyof typeof WORKFLOW_STATUS_LABELS] ?? tx.workflowStatus,
      currentStepKey: tx.currentStepKey,
    },
    steps: steps.map((s) => ({ key: s.key, order: s.order, title: s.title, status: s.status })),
    documents: documents.map((d) => ({
      id: String(d._id),
      title: d.title,
      documentType: d.documentType,
      workflowStatus: d.workflowStatus,
      currentVersionId: d.currentVersionId ? String(d.currentVersionId) : null,
      createdAt: d.createdAt,
    })),
  };
}
