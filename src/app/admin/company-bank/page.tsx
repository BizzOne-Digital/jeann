import { requirePortalAccess } from "@/lib/auth/portal-access";
import { getAuthContext } from "@/lib/auth/auth-context";
import { hasPermission } from "@/lib/authorization/permissions";
import { PortalPage } from "@/components/portal/PortalPage";
import { AdminCompanyBank } from "@/components/admin/AdminCompanyBank";

export const dynamic = "force-dynamic";

export default async function CompanyBankPage() {
  const session = await requirePortalAccess("admin");
  const ctx = session.userId ? await getAuthContext(String(session.userId)) : null;
  const canEdit = Boolean(ctx && hasPermission(ctx.permissions, "users:write"));
  return (
    <PortalPage title="Company details for documents" description="Finekarts' address, contact, signatory, corporation, business and tax numbers and bank details. Managers only. Not shown on the public site.">
      {canEdit ? <AdminCompanyBank /> : <p className="rounded border border-[var(--line)] p-4 text-sm text-[var(--stone)]">Only managers can view and edit these details.</p>}
    </PortalPage>
  );
}
