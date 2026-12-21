import { PortalAppShell } from "@/components/portal/PortalAppShell";
import { Sidebar } from "@/components/portal/Sidebar";
import { requirePortalAccess } from "@/lib/auth/portal-access";

export const dynamic = "force-dynamic";

export default async function BrokerLayout({ children }: { children: React.ReactNode }) {
  await requirePortalAccess("broker");
  return (
    <PortalAppShell>
      <div className="portal-shell md:flex">
        <Sidebar title="Buying portal: Broker" links={[
            { href: "/portal/broker", label: "Submissions" },
            { href: "/portal/broker/company-details", label: "Company details" },
          ]} />
        <main className="min-w-0 w-full max-w-full flex-1 overflow-x-clip p-4 sm:p-6 md:p-10">{children}</main>
      </div>
    </PortalAppShell>
  );
}
