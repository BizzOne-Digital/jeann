import { requirePortalAccess } from "@/lib/auth/portal-access";
import { getAuthContext } from "@/lib/auth/auth-context";
import { hasPermission } from "@/lib/authorization/permissions";
import { PortalPage } from "@/components/portal/PortalPage";
import { AdminCommission } from "@/components/admin/AdminCommission";

export const dynamic = "force-dynamic";

export default async function CommissionPage() {
  const session = await requirePortalAccess("admin");
  const ctx = session.userId ? await getAuthContext(String(session.userId)) : null;
  const canManage = Boolean(ctx && hasPermission(ctx.permissions, "users:write"));
  return (
    <PortalPage
      title="Agent and Broker Commission"
      description="Issue a commission schedule for each contract: the rate per metric ton (never above the cap), the currency, and one payment for each delivery."
    >
      {canManage ? <AdminCommission /> : <p className="rounded border border-[var(--line)] p-4 text-sm text-[var(--stone)]">Only managers can view and change commission schedules.</p>}
    </PortalPage>
  );
}
