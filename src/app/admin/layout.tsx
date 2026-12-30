import { PortalAppShell } from "@/components/portal/PortalAppShell";
import { Sidebar, type PortalLinkGroup } from "@/components/portal/Sidebar";
import { requirePortalAccess } from "@/lib/auth/portal-access";

export const dynamic = "force-dynamic";

/**
 * The menu follows the way an order moves, so every item has a place in completing orders (client, 2026-11-30: "every tab
 * should play a role in completing orders"). The first group is the daily work; the website content and the system
 * settings are kept apart and start closed.
 */
const GROUPS: PortalLinkGroup[] = [
  {
    title: "Order desk (daily work)",
    defaultOpen: true,
    links: [
      { label: "Dashboard", href: "/admin" },
      { label: "1. Buyer Requests", href: "/admin/buyer-requests" },
      { label: "2. Transactions", href: "/admin/transactions" },
      { label: "3. Shipments", href: "/admin/shipments" },
      { label: "4. Finance & Reports", href: "/admin/finance" },
    ],
  },
  {
    title: "Buyers and suppliers",
    defaultOpen: true,
    links: [
      { label: "Buyer Organizations", href: "/admin/buyers" },
      { label: "Supplier Organizations", href: "/admin/suppliers" },
      { label: "Agents, Brokers and Suppliers (review)", href: "/admin/organizations" },
      { label: "Supplier Offers", href: "/admin/supplier-offers" },
      { label: "Invitations", href: "/admin/invitations" },
      { label: "Agent, Broker and Buyer Terms", href: "/admin/intermediary-terms" },
      { label: "Agent and Broker Commission", href: "/admin/commission" },
      { label: "Manager Notes", href: "/admin/manager-notes" },
      { label: "Agent Submissions", href: "/admin/agent-deals" },
      { label: "Broker Submissions", href: "/admin/broker-deals" },
    ],
  },
  {
    title: "Documents and workflow setup",
    links: [
      { label: "Contract Automation", href: "/admin/contract-automation" },
      { label: "Documents & Templates", href: "/admin/documents" },
      { label: "Step Templates", href: "/admin/step-templates" },
      { label: "Payment Terms", href: "/admin/payment-terms" },
      { label: "Validation Rules", href: "/admin/validation-rules" },
      { label: "Terms & Policies", href: "/admin/terms" },
      { label: "Warnings & Notices", href: "/admin/portal-notices" },
    ],
  },
  {
    title: "Products and offers",
    links: [
      { label: "Products", href: "/admin/products" },
      { label: "Packaging", href: "/admin/packaging" },
      { label: "Trade Offers", href: "/admin/trade-offers" },
      { label: "Trade Alert", href: "/admin/trade-alert" },
      { label: "Purchase Requests (website enquiries)", href: "/admin/purchase-requests" },
    ],
  },
  {
    title: "Staff and company",
    defaultOpen: true,
    links: [
      { label: "Employees & Roles", href: "/admin/employees" },
      { label: "Company details for documents", href: "/admin/company-bank" },
    ],
  },
  {
    title: "Website content",
    links: [
      { label: "Website Pages", href: "/admin/pages" },
      { label: "Insights", href: "/admin/insights" },
      { label: "Testimonials", href: "/admin/testimonials" },
      { label: "FAQs", href: "/admin/faqs" },
      { label: "Team", href: "/admin/team" },
      { label: "Bookings", href: "/admin/bookings" },
    ],
  },
  {
    title: "System and security",
    links: [
      { label: "Approvals", href: "/admin/approvals" },
      { label: "Integrations", href: "/admin/integrations" },
      { label: "Logistics companies", href: "/admin/carriers" },
      { label: "Global Settings", href: "/admin/settings" },
      { label: "Security", href: "/admin/security" },
      { label: "Audit Log", href: "/admin/audit" },
      { label: "AI Knowledge", href: "/admin/ai" },
    ],
  },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requirePortalAccess("admin");
  return (
    <PortalAppShell>
      <div className="portal-shell md:flex">
        <Sidebar title="Administration" groups={GROUPS} />
        <main className="min-w-0 w-full max-w-full flex-1 overflow-x-clip p-4 sm:p-6 md:p-10">
          {children}
        </main>
      </div>
    </PortalAppShell>
  );
}
