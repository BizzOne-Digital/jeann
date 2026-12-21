import { PortalPage } from "@/components/portal/PortalPage";
import { HolderDocumentForm } from "@/components/portal/HolderDocumentForm";

export const dynamic = "force-dynamic";

export default async function BuyerDocumentFormPage({ params }: { params: Promise<{ txId: string; docId: string }> }) {
  const { txId, docId } = await params;
  return (
    <PortalPage title="Read and complete the document" description="Read the whole document. Fill the parts shown in red, check the preview, submit it to Finekarts, and download your copy.">
      <HolderDocumentForm apiBase={`/api/portal/forms/${txId}/${docId}`} backHref="/portal/buyer/transactions" />
    </PortalPage>
  );
}
