import Link from "next/link";
import { PortalPage } from "@/components/portal/PortalPage";
import { StatPill } from "@/components/portal/StatPill";
import { tryConnectMongo, isMongoConfigured } from "@/lib/db/mongoose";
import { countOrdersToForward, countVerifiedSuppliers } from "@/lib/transactions/supplier-forwarding";

export const dynamic = "force-dynamic";

type QueueItem = { label: string; detail: string; href: string; count: number };

/** The way an order moves through the platform. Each stage is a page the team uses every day. */
const ORDER_FLOW = [
  { n: "1", title: "Buyer submits", detail: "The buyer fills the ICPO form in the buyer portal.", href: "/admin/buyer-requests", cta: "Buyer Requests" },
  { n: "2", title: "You reply and decide", detail: "Read it, ask for more information, qualify, then convert.", href: "/admin/buyer-requests", cta: "Open the inbox" },
  { n: "3", title: "Workflow runs", detail: "Stage 1 (buyer) and stage 2 (supplier): documents, PSA, signatures, LC.", href: "/admin/transactions", cta: "Transactions" },
  { n: "4", title: "Ship and deliver", detail: "Lots, inspection, tracking, bill of lading.", href: "/admin/shipments", cta: "Shipments" },
  { n: "5", title: "Money", detail: "Fees, LC, MT101, supplier payment, invoices and reports.", href: "/admin/finance", cta: "Finance & Reports" },
];

export default async function AdminPage() {
  const mongoConfigured = isMongoConfigured();
  const conn = mongoConfigured ? await tryConnectMongo() : null;

  const queue: QueueItem[] = [];
  let openTransactions = 0;
  let products = 0;
  let users = 0;

  if (conn) {
    const models = await import("@/models");
    const [toForward, verifiedSuppliers] = await Promise.all([countOrdersToForward(), countVerifiedSuppliers()]);
    const [waiting, ready, buyersWaiting, offersWaiting, docsToReview, open, productCount, userCount] = await Promise.all([
      models.PurchaseRequest.countDocuments({ status: { $in: ["submitted", "under_review", "new"] } }),
      models.PurchaseRequest.countDocuments({ status: "qualified" }),
      models.Organization.countDocuments({ type: "buyer", status: "pending", deletedAt: null }),
      models.SupplierOffer.countDocuments({ status: { $in: ["submitted", "under_review"] } }),
      models.Document.countDocuments({ workflowStatus: "under_review", deletedAt: null }),
      models.Transaction.countDocuments({ status: { $ne: "cancelled" }, closedAt: null, deletedAt: null }),
      models.Product.countDocuments({ deletedAt: null }),
      models.User.countDocuments({ deletedAt: null }),
    ]);
    openTransactions = open;
    products = productCount;
    users = userCount;
    queue.push(
      { label: "Buyer requests waiting for your reply", detail: "Open each one, reply or decide.", href: "/admin/buyer-requests", count: waiting },
      { label: "Qualified requests ready to become transactions", detail: "Press Convert into a transaction.", href: "/admin/buyer-requests", count: ready },
      {
        label: "Orders to forward to a supplier",
        detail: verifiedSuppliers
          ? `${verifiedSuppliers} verified supplier${verifiedSuppliers === 1 ? "" : "s"} available. Open the order and forward it.`
          : "No verified supplier yet. Verify one in Supplier Organizations.",
        href: verifiedSuppliers ? "/workspace/transactions" : "/admin/suppliers",
        count: toForward,
      },
      { label: "Buyers waiting for approval", detail: "Approve or decline the company.", href: "/admin/buyers", count: buyersWaiting },
      { label: "Supplier offers waiting", detail: "Review and convert to a supplier order.", href: "/admin/supplier-offers", count: offersWaiting },
      { label: "Documents waiting for review", detail: "Approve or request changes inside the transaction.", href: "/workspace/transactions", count: docsToReview },
    );
  }

  const totalWaiting = queue.reduce((sum, q) => sum + q.count, 0);

  return (
    <PortalPage title="Order desk" description="Everything that needs you today, and the way an order moves from the buyer to the money.">
      <div className="space-y-8">
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--stone)]">
            Needs your action {conn ? `(${totalWaiting})` : ""}
          </h2>
          {conn ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {queue.map((q) => (
                <Link
                  key={q.label}
                  href={q.href}
                  className={`rounded-lg border bg-white p-4 transition hover:border-[var(--ocean)] ${q.count > 0 ? "border-amber-300" : "border-[var(--line)]"}`}
                >
                  <p className="text-3xl font-semibold text-[var(--navy)]">{q.count}</p>
                  <p className="mt-1 text-sm font-semibold text-[var(--navy)]">{q.label}</p>
                  <p className="mt-0.5 text-xs text-[var(--stone)]">{q.detail}</p>
                </Link>
              ))}
              <Link href="/workspace/transactions" className="rounded-lg border border-[var(--line)] bg-white p-4 transition hover:border-[var(--ocean)]">
                <p className="text-3xl font-semibold text-[var(--navy)]">{openTransactions}</p>
                <p className="mt-1 text-sm font-semibold text-[var(--navy)]">Open transactions</p>
                <p className="mt-0.5 text-xs text-[var(--stone)]">Open one to see its workflow, documents, fees and stages.</p>
              </Link>
            </div>
          ) : (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">The database is not connected, so the counts cannot be shown.</p>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--stone)]">How an order moves</h2>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {ORDER_FLOW.map((step) => (
              <li key={step.n} className="rounded-lg border border-[var(--line)] bg-white p-4">
                <p className="text-xs font-semibold text-[var(--ocean)]">Step {step.n}</p>
                <p className="mt-1 text-sm font-semibold text-[var(--navy)]">{step.title}</p>
                <p className="mt-1 text-xs text-[var(--stone)]">{step.detail}</p>
                <Link href={step.href} className="mt-2 inline-block text-xs font-semibold text-[var(--navy)] underline">
                  {step.cta}
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--stone)]">Set up once</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { href: "/admin/invitations", label: "Invitations: invite a buyer, agent, broker, supplier or staff member" },
              { href: "/admin/products", label: `Products (${products}): names and product codes (RPO, CPO, ICU)` },
              { href: "/admin/contract-automation", label: "Contract Automation: SCO, FCO, ICPO and PSA wording" },
              { href: "/admin/settings", label: "Global Settings: corporation number, signature, seal" },
              { href: "/admin/integrations", label: "Integrations: email, SMS, storage and tracking status" },
            ].map((l) => (
              <Link key={l.href} href={l.href} className="rounded-lg border border-[var(--line)] bg-white px-4 py-3 text-sm font-semibold text-[var(--navy)] transition hover:border-[var(--ocean)]">
                {l.label}
              </Link>
            ))}
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-3">
          <StatPill label="Database" value={conn ? "Connected" : mongoConfigured ? "URI set, unreachable" : "Not configured"} />
          <StatPill label="Users" value={String(users)} />
          <StatPill label="Products" value={String(products)} />
        </div>
      </div>
    </PortalPage>
  );
}
