import { PortalPage } from "@/components/portal/PortalPage";
import { TransactionWorkspaceTabs } from "@/components/portal/TransactionWorkspaceTabs";
import { hasAdminAccess, requirePortalAccess } from "@/lib/auth/portal-access";

export default async function WorkspaceTransactionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePortalAccess("workspace");
  const showCostSchedule = await hasAdminAccess();
  const { id } = await params;

  return (
    <PortalPage
      title="Transaction workspace"
      description="Steps 1–6, documents, finance, banking, and staff actions."
    >
      {showCostSchedule ? <p className="mb-3 text-sm"><a className="underline" href={`/workspace/transactions/${id}/audit`}>Audit trail of this order (managers only)</a></p> : null}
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
