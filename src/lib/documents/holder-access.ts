import { Types } from "mongoose";
import { ForbiddenError } from "@/lib/auth/errors";
import { getAuthContext } from "@/lib/auth/auth-context";
import { assertBuyerTransactionAccess, loadTransactionForBuyer } from "@/lib/transactions/buyer-access";
import { loadAgentOrder } from "@/lib/portal/agent-orders";
import { tryConnectMongo } from "@/lib/db/mongoose";

export type HolderAccess = {
  kind: "buyer" | "agent";
  /** The organization whose people filled or may fill the form (the buyer's, or the agent's own). */
  holderOrganizationId: string;
  tx: { _id: unknown; transactionNumber?: string; organizationId: unknown };
};

/**
 * Who may open a document form: the buyer for the orders of their own account, or an agent for the orders of the deals
 * that agent organization submitted. Anyone else, including every other account, is refused. A supplier never gets this.
 */
export async function resolveHolderAccess(userId: string, transactionId: string): Promise<HolderAccess> {
  await tryConnectMongo();
  const ctx = await getAuthContext(userId);
  if (!ctx) throw new ForbiddenError("Authentication required");
  const roles = ctx.memberships.filter((m) => m.status === "active").flatMap((m) => m.roles);
  if (roles.some((r) => r.startsWith("buyer_"))) {
    const access = await assertBuyerTransactionAccess(userId);
    const tx = await loadTransactionForBuyer(transactionId, userId, access.organizationId);
    return { kind: "buyer", holderOrganizationId: access.organizationId, tx };
  }
  if (roles.some((r) => r === "agent_org_admin" || r === "agent_member")) {
    const { tx, agentOrganizationId } = await loadAgentOrder(userId, transactionId);
    return { kind: "agent", holderOrganizationId: agentOrganizationId, tx };
  }
  throw new ForbiddenError("Order not found");
}

/** The user ids of one organization, used to show a person every copy their own organization submitted. */
export async function organizationUserIds(organizationId: string): Promise<string[]> {
  await tryConnectMongo();
  const { OrganizationMembership } = await import("@/models");
  const rows = await OrganizationMembership.find({ organizationId: new Types.ObjectId(organizationId), deletedAt: null }).select("userId").lean();
  return rows.map((r) => String(r.userId));
}
