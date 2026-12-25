import { PortalAppShell } from "@/components/portal/PortalAppShell";
import { Sidebar } from "@/components/portal/Sidebar";
import { requirePortalAccess } from "@/lib/auth/portal-access";
import { intermediaryTermsGate } from "@/lib/terms/intermediary-gate";
import { IntermediaryTermsAcceptance } from "@/components/portal/IntermediaryTermsAcceptance";

export const dynamic = "force-dynamic";

export default async function BrokerLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePortalAccess("broker");
  // The portal stays closed until every published terms document has been accepted.
  const gate = session.userId ? await intermediaryTermsGate("broker", String(session.userId)) : null;
  if (gate && gate.organizationId && gate.pending.length > 0) {
    return (
      <PortalAppShell>
        <main className="p-4 sm:p-6 md:p-10">
          <IntermediaryTermsAcceptance terms={gate.pending} organizationId={gate.organizationId} kind="broker" />
        </main>
      </PortalAppShell>
    );
  }
  return (
    <PortalAppShell>
      <div className="portal-shell md:flex">
        <Sidebar title="Buying portal: Broker" links={[
            { href: "/portal/broker", label: "Submissions" },
            { href: "/portal/broker/commission", label: "Commission" },
            { href: "/portal/broker/company-details", label: "Company details" },
          ]} />
        <main className="min-w-0 w-full max-w-full flex-1 overflow-x-clip p-4 sm:p-6 md:p-10">{children}</main>
      </div>
    </PortalAppShell>
  );
}
