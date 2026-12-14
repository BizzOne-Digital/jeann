import { PortalPage } from "@/components/portal/PortalPage";
import { TransactionAuditTrail } from "@/components/portal/TransactionAuditTrail";
import { requirePortalAccess } from "@/lib/auth/portal-access";

export const dynamic = "force-dynamic";

export default async function WorkspaceTransactionAuditPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePortalAccess("workspace");
  const { id } = await params;
  return (
    <PortalPage title="Audit trail" description="Who did what, when, and why, for this order. Each event is chained to the one before it, so any change shows.">
      <TransactionAuditTrail transactionId={id} />
    </PortalPage>
  );
}
