import { requirePortalAccess } from "@/lib/auth/portal-access";
import { PortalPage } from "@/components/portal/PortalPage";
import { AdminIntermediaryTerms } from "@/components/admin/AdminIntermediaryTerms";

export const dynamic = "force-dynamic";

export default async function IntermediaryTermsPage() {
  await requirePortalAccess("admin");
  return (
    <PortalPage
      title="Agent and Broker Terms"
      description="An agent or broker must accept the terms and conditions before the account can trade. Publish the text here; a new version asks every agent or broker to accept again."
    >
      <AdminIntermediaryTerms />
    </PortalPage>
  );
}
