import { PortalPage } from "@/components/portal/PortalPage";
import { AccountDocumentForm } from "@/components/portal/AccountDocumentForm";
import { EndBuyerSign } from "@/components/portal/EndBuyerSign";
import { resolveEndBuyerLink } from "@/lib/end-buyer/links";

export const dynamic = "force-dynamic";
export const metadata = { title: "Complete your document", robots: { index: false, follow: false } };

export default async function EndBuyerLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await resolveEndBuyerLink(token);
  const signing = "link" in r && r.link?.purpose === "sign";
  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-8">
      {signing ? (
        <PortalPage title="Sign your document" description="Read the document, sign it, and attach a copy of your passport. This link works for 72 hours and only once.">
          <EndBuyerSign token={token} />
        </PortalPage>
      ) : (
        <PortalPage title="Complete your document" description="Read the whole document. Fill the parts shown in red, preview it, then submit it. This link works for 72 hours.">
          <AccountDocumentForm apiUrl={`/api/public/end-buyer/${token}`} submittedMessage="Thank you. Your part has been sent to Finekarts and your agent." />
        </PortalPage>
      )}
    </main>
  );
}
