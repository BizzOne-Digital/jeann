import { requirePortalAccess } from "@/lib/auth/portal-access";
import { isMongoConfigured, tryConnectMongo } from "@/lib/db/mongoose";
import { AgentDealForm } from "@/components/portal/AgentDealForm";
import { PortalPage } from "@/components/portal/PortalPage";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  accepted: "Accepted",
  declined: "Declined",
  more_information_required: "More information needed",
};

const ROLES = {
  agent: ["agent_org_admin", "agent_member"],
  broker: ["broker_org_admin", "broker_member"],
};

import { AgentDealReplyForm } from "@/components/portal/AgentDealReplyForm";
import { WORKFLOW_STATUS_LABELS } from "@/lib/transactions/workflow";

export async function IntermediaryDashboard({ kind }: { kind: "agent" | "broker" }) {
  const session = await requirePortalAccess(kind);
  let agentNumber: string | null = null;
  let products: { name: string; code: string }[] = [];
  let deals: Array<{ id: string; reference: string; buyer: string; supplier: string; product: string; type: string; status: string; date: string; note: string; order?: string; orderId?: string; progress?: string }> = [];

  if (isMongoConfigured()) {
    await tryConnectMongo();
    products = (await (await import("@/lib/products/resolve")).listCodedProducts()).map((p) => ({ name: p.name, code: p.code }));
    const { OrganizationMembership, AgentDeal, PurchaseRequest, Transaction } = await import("@/models");
    const membership = await OrganizationMembership.findOne({
      userId: session.userId,
      status: "active",
      deletedAt: null,
      roles: { $in: ROLES[kind] },
    }).lean();
    if (membership) {
      if (kind === "agent") {
        const { ensureAgentNumber } = await import("@/lib/agents/agent-number");
        agentNumber = await ensureAgentNumber(String(membership.organizationId));
      }
      const items = await AgentDeal.find({ agentOrganizationId: membership.organizationId, channel: kind })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      // Once Finekarts turns the deal into an order, the agent follows it here: the order number and the stage only.
      // Never the supplier, the price build-up, the documents or the buyer account of another party.
      const requests = await PurchaseRequest.find({ agentDealId: { $in: items.map((d) => d._id) } })
        .select("agentDealId convertedTransactionId")
        .lean();
      const txs = await Transaction.find({ _id: { $in: requests.map((r) => r.convertedTransactionId).filter(Boolean) } })
        .select("transactionNumber workflowStatus")
        .lean();
      const txById = new Map(txs.map((t) => [String(t._id), t]));
      const orderByDeal = new Map(
        requests.map((r) => [String(r.agentDealId), r.convertedTransactionId ? txById.get(String(r.convertedTransactionId)) : undefined]),
      );
      deals = items.map((d) => ({
        order: orderByDeal.get(String(d._id))?.transactionNumber,
        orderId: orderByDeal.get(String(d._id)) ? String(orderByDeal.get(String(d._id))!._id) : undefined,
        progress: orderByDeal.get(String(d._id)) ? WORKFLOW_STATUS_LABELS[orderByDeal.get(String(d._id))!.workflowStatus as keyof typeof WORKFLOW_STATUS_LABELS] : undefined,
        id: String(d._id),
        reference: d.reference,
        buyer: d.buyerCompanyName,
        supplier: d.supplierCompanyName ?? "",
        product: d.productName,
        type: String(d.documentType).toUpperCase(),
        status: d.status,
        note: d.staffNotes ?? "",
        date: new Date(d.createdAt).toLocaleDateString("en-CA"),
      }));
    }
  }

  const columns = ["Reference", "Buyer", ...(kind === "broker" ? ["Supplier"] : []), "Product", "Document", "Status", "Date"];

  return (
    <PortalPage
      title={kind === "broker" ? "Broker submissions" : "Agent submissions"}
      description={
        kind === "broker"
          ? "Introduce a buyer and a supplier to Finekarts by uploading the buyer's LOI or ICPO."
          : "Bring a deal to Finekarts for your principal by uploading the end buyer's LOI or ICPO."
      }
    >
      <div className="space-y-8">
        {agentNumber ? (
          <p className="rounded-lg border border-[var(--line)] bg-white p-4 text-sm">
            Your Agent ID: <strong className="text-[var(--navy)]">{agentNumber}</strong>
            <span className="block text-xs text-[var(--stone)]">Every order that comes from your deals carries this number, so your orders are never mixed with another agent's.</span>
          </p>
        ) : null}
        <AgentDealForm kind={kind} products={products} />
        <section>
          <h2 className="mb-3 text-base font-semibold text-[var(--navy)]">Your submissions</h2>
          {deals.length === 0 ? (
            <p className="text-sm text-[var(--stone)]">No submissions yet.</p>
          ) : (
            <div className="table-scroll rounded-lg border border-[var(--line)] bg-white">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-[var(--line)] bg-[var(--cream)]/60 text-xs uppercase tracking-wide text-[var(--stone)]">
                  <tr>
                    {columns.map((c) => (
                      <th key={c} className="px-4 py-3 font-medium">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {deals.map((d) => (
                    <tr key={d.id} className="border-b border-[var(--line)] last:border-0">
                      <td className="px-4 py-3 font-medium">{d.reference}</td>
                      <td className="px-4 py-3">{d.buyer}</td>
                      {kind === "broker" ? <td className="px-4 py-3">{d.supplier}</td> : null}
                      <td className="px-4 py-3">{d.product}</td>
                      <td className="px-4 py-3">{d.type}</td>
                      <td className="px-4 py-3">
                        {STATUS_LABEL[d.status] ?? d.status}
                        {d.order ? (
                          <span className="mt-1 block text-xs text-[var(--navy)]">
                            Order {d.order}{d.progress ? ` · ${d.progress}` : ""}
                            {kind === "agent" && d.orderId ? (
                              <> · <a className="underline" href={`/portal/agent/orders/${d.orderId}`}>Open order</a></>
                            ) : null}
                          </span>
                        ) : null}
                        {d.note ? <span className="mt-1 block whitespace-pre-line text-xs text-[var(--stone)]">Finekarts: {d.note}</span> : null}
                        {d.status === "more_information_required" ? <AgentDealReplyForm kind={kind} dealId={d.id} /> : null}
                      </td>
                      <td className="px-4 py-3">
                        {d.date}
                        <a className="mt-1 block text-xs underline" href={`/api/portal/${kind}/deals/${d.id}/file`}>
                          Download my copy
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </PortalPage>
  );
}
