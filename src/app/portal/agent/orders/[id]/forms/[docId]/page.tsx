import { PortalPage } from "@/components/portal/PortalPage";
import { AccountDocumentForm } from "@/components/portal/AccountDocumentForm";

export const dynamic = "force-dynamic";

export default async function AgentDocumentFormPage({ params }: { params: Promise<{ id: string; docId: string }> }) {
  const { id, docId } = await params;
  return (
    <PortalPage title="Complete the document for the end buyer" description="Only if you are authorized in writing to act for the end buyer. Otherwise send the end buyer a link from the order page. The agent never signs.">
      <AccountDocumentForm
        apiUrl={`/api/portal/agent/orders/${id}/documents/${docId}/form`}
        backHref={`/portal/agent/orders/${id}`}
        authorizationNotice="I confirm that I am authorized in writing to act on behalf of the end buyer for this document."
      />
    </PortalPage>
  );
}
