import { requirePortalAccess } from "@/lib/auth/portal-access";
import { getAuthContext } from "@/lib/auth/auth-context";
import { hasPermission } from "@/lib/authorization/permissions";
import { PortalPage } from "@/components/portal/PortalPage";
import { AdminEmployeeProfile } from "@/components/admin/AdminEmployeeProfile";

export const dynamic = "force-dynamic";

export default async function EmployeeProfilePage({ params }: { params: Promise<{ userId: string }> }) {
  const session = await requirePortalAccess("admin");
  const { userId } = await params;
  const ctx = session.userId ? await getAuthContext(String(session.userId)) : null;
  const canView = Boolean(ctx && hasPermission(ctx.permissions, "users:write"));
  return (
    <PortalPage title="Employee profile" description="Role, position, career application and documents of one staff member. Managers only.">
      <p className="mb-3 text-sm"><a className="underline" href="/admin/employees">Back to Employees and Roles</a></p>
      {canView ? <AdminEmployeeProfile userId={userId} /> : <p className="rounded border border-[var(--line)] p-4 text-sm text-[var(--stone)]">Only managers can open employee profiles.</p>}
    </PortalPage>
  );
}
