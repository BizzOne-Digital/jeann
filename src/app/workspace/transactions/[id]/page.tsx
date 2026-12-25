import { PortalPage } from "@/components/portal/PortalPage";
import { TransactionWorkspaceTabs } from "@/components/portal/TransactionWorkspaceTabs";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { Types } from "mongoose";
import { hasAdminAccess, requirePortalAccess } from "@/lib/auth/portal-access";
import { BankingAdviserPanel } from "@/components/portal/BankingAdviserPanel";

export default async function WorkspaceTransactionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePortalAccess("workspace");
  const showCostSchedule = await hasAdminAccess();
  const { id } = await params;

  // Which agent the order was created under. Shown in its own box, apart from the Transaction ID.
  let agentNumber: string | null = null;
  let agentName: string | null = null;
  let traceNumber: string | null = null;
  if (Types.ObjectId.isValid(id)) {
    try {
      await tryConnectMongo();
      const { Transaction, Organization } = await import("@/models");
      const tx = await Transaction.findById(id).select("agentNumber agentOrganizationId traceNumber").lean();
      if (showCostSchedule && tx?.traceNumber) traceNumber = tx.traceNumber;
      if (tx?.agentNumber) {
        agentNumber = tx.agentNumber;
        const org = tx.agentOrganizationId ? await Organization.findById(tx.agentOrganizationId).select("legalName").lean() : null;
        agentName = org?.legalName ?? null;
      }
    } catch {
      /* the order page still opens without the agent box */
    }
  }

  return (
    <PortalPage
      title="Transaction workspace"
      description="Steps 1–6, documents, finance, banking, and staff actions."
    >
      {showCostSchedule ? <p className="mb-3 text-sm"><a className="underline" href={`/workspace/transactions/${id}/audit`}>Audit trail of this order (managers only)</a></p> : null}
      {showCostSchedule ? <BankingAdviserPanel transactionId={id} /> : null}
      {traceNumber ? (
        <div className="mb-3 rounded border border-[var(--line)] bg-white px-4 py-2 text-sm">
          <span className="text-[var(--stone)]">Admin trace number (agent, broker, buyer): </span>
          <strong className="text-[var(--navy)]">{traceNumber}</strong>
        </div>
      ) : null}
      {agentNumber ? (
        <div className="mb-3 rounded border border-[var(--line)] bg-white px-4 py-2 text-sm">
          <span className="text-[var(--stone)]">Created under agent: </span>
          <strong className="text-[var(--navy)]">{agentNumber}</strong>
          {agentName ? <span className="text-[var(--stone)]"> ({agentName})</span> : null}
        </div>
      ) : null}
      <TransactionWorkspaceTabs
        transactionId={id}
        apiBase="/api/workspace/transactions"
        mode="buyer"
        showFinance
        showStaffActions
        showCostSchedule={showCostSchedule}
      />
    </PortalPage>
  );
}
