import { PortalPage } from "@/components/portal/PortalPage";
import { IntegrationsHealthPanel } from "@/components/admin/IntegrationsHealthPanel";
import { integrationStatus } from "@/lib/config/env";

export const dynamic = "force-dynamic";

type Service = { name: string; usedFor: string; state: "on" | "off" | "later"; detail?: string };

/** Plain list of what is connected and what each connection does in the order process. No secret is ever shown. */
function services(): Service[] {
  const s = integrationStatus();
  return [
    { name: "Database", usedFor: "Stores every request, transaction, document and fee.", state: s.mongodb ? "on" : "off" },
    { name: "Email", usedFor: "Approval emails to you, verification codes and messages to buyers and suppliers.", state: s.email ? "on" : "off" },
    { name: "SMS", usedFor: "Phone verification codes at registration.", state: s.sms ? "on" : "later", detail: s.sms ? undefined : "Not needed: the email code is accepted." },
    { name: "File storage", usedFor: "Keeps every uploaded and generated document (PSA, ICPO, invoices).", state: s.storage ? "on" : "off", detail: String(s.storage) },
    { name: "Shipment tracking", usedFor: "Updates lots and containers on the Shipments page.", state: s.terminal49 || s.easypost ? "on" : "later", detail: s.terminal49 || s.easypost ? undefined : "Not connected: staff record tracking events by hand." },
    { name: "Company verification (KYB)", usedFor: "Checks a buyer's or supplier's company registration.", state: s.kybVerification ? "on" : "later", detail: s.kybVerification ? undefined : "Not connected: staff verify the company profile by hand." },
    { name: "AI assistant", usedFor: "Drafting help for the team.", state: s.gemini || s.groq ? "on" : "later", detail: s.gemini || s.groq ? undefined : "Optional." },
    { name: "CRM and newsletter", usedFor: "Sends contacts to a mailing or CRM tool.", state: s.crm !== "none" || s.newsletter !== "none" ? "on" : "later", detail: s.crm !== "none" || s.newsletter !== "none" ? undefined : "Optional: not needed to take orders." },
  ];
}

const BADGE: Record<Service["state"], { label: string; className: string }> = {
  on: { label: "Connected", className: "bg-green-100 text-green-800" },
  off: { label: "Needs attention", className: "bg-red-100 text-red-800" },
  later: { label: "Not connected, not needed yet", className: "bg-stone-100 text-stone-700" },
};

export default function IntegrationsAdminPage() {
  const list = services();
  return (
    <PortalPage title="Integrations" description="What is connected to the platform and what each connection does for your orders. Credentials are never displayed.">
      <div className="space-y-6">
        <section className="rounded-lg border border-[var(--line)] bg-white p-5">
          <h2 className="font-semibold text-[var(--navy)]">Connected services</h2>
          <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
            {list.map((svc) => (
              <li key={svc.name} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-[var(--navy)]">{svc.name}</p>
                  <p className="mt-0.5 text-xs text-[var(--stone)]">{svc.usedFor}</p>
                  {svc.detail ? <p className="mt-0.5 text-xs text-[var(--stone)]">{svc.detail}</p> : null}
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${BADGE[svc.state].className}`}>{BADGE[svc.state].label}</span>
              </li>
            ))}
          </ul>
        </section>
        <IntegrationsHealthPanel />
      </div>
    </PortalPage>
  );
}
