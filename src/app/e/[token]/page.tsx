import { PortalPage } from "@/components/portal/PortalPage";
import { AccountDocumentForm } from "@/components/portal/AccountDocumentForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Complete your document", robots: { index: false, follow: false } };

export default async function EndBuyerLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-8">
      <PortalPage title="Complete your document" description="Read the whole document. Fill the parts shown in red, preview it, then submit it. This link works for 72 hours.">
        <AccountDocumentForm apiUrl={`/api/public/end-buyer/${token}`} submittedMessage="Thank you. Your part has been sent to Finekarts and your agent." />
      </PortalPage>
    </main>
  );
}
