import { requirePortalAccess } from "@/lib/auth/portal-access";
import { getAuthContext } from "@/lib/auth/auth-context";
import { hasPermission } from "@/lib/authorization/permissions";
import { PortalPage } from "@/components/portal/PortalPage";
import { AdminIntermediaryTerms } from "@/components/admin/AdminIntermediaryTerms";

export const dynamic = "force-dynamic";

export default async function IntermediaryTermsPage() {
  const session = await requirePortalAccess("admin");
  // Only managers (CEO / super admin and general manager) can read or change the text; everyone else sees a notice.
  const ctx = session.userId ? await getAuthContext(String(session.userId)) : null;
  const canEdit = Boolean(ctx && hasPermission(ctx.permissions, "users:write"));
  return (
    <PortalPage
      title="Agent, Broker and Buyer Terms"
      description="An agent, broker or buyer must accept the terms and conditions before the account can trade. Save a draft, edit it later, and publish when it is final; a new published version asks every account of that type to accept again."
    >
      {canEdit ? (
        <AdminIntermediaryTerms />
      ) : (
        <p className="rounded border border-[var(--line)] p-4 text-sm text-[var(--stone)]">
          Only managers can view and edit the agent, broker and buyer terms. Please ask a manager if the text needs to change.
        </p>
      )}
    </PortalPage>
  );
}
