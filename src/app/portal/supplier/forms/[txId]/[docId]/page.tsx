import { PortalPage } from "@/components/portal/PortalPage";
import { AccountDocumentForm } from "@/components/portal/AccountDocumentForm";

export const dynamic = "force-dynamic";

export default async function SupplierDocumentFormPage({ params }: { params: Promise<{ txId: string; docId: string }> }) {
  const { txId, docId } = await params;
  return (
    <PortalPage title="Read and complete the document" description="Read the whole document. Fill the parts shown in red, preview it, then submit it to Finekarts.">
      <AccountDocumentForm apiUrl={`/api/portal/supplier/transactions/${txId}/documents/${docId}/form`} backHref="/portal/supplier/transactions" />
    </PortalPage>
  );
}
