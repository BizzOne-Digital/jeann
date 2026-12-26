import { requirePortalAccess } from "@/lib/auth/portal-access";
import { getAuthContext } from "@/lib/auth/auth-context";
import { hasPermission } from "@/lib/authorization/permissions";
import { PortalPage } from "@/components/portal/PortalPage";
import { AdminManagerNote } from "@/components/admin/AdminManagerNote";

export const dynamic = "force-dynamic";

export default async function ManagerNotesPage() {
  const session = await requirePortalAccess("admin");
  const ctx = session.userId ? await getAuthContext(String(session.userId)) : null;
  const canEdit = Boolean(ctx && hasPermission(ctx.permissions, "users:write"));
  return (
    <PortalPage title="Manager Notes" description="Private notes for managers. Not visible in any portal and not part of the terms.">
      {canEdit ? (
        <AdminManagerNote />
      ) : (
        <p className="rounded border border-[var(--line)] p-4 text-sm text-[var(--stone)]">Only managers can view and edit these notes.</p>
      )}
    </PortalPage>
  );
}
