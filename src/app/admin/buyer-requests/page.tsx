import Link from "next/link";
import { requirePortalAccess } from "@/lib/auth/portal-access";
import { PortalPage } from "@/components/portal/PortalPage";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const dynamic = "force-dynamic";

const OPEN = ["submitted", "under_review", "new", "more_information_required", "qualified"];

const STATUS_LABEL: Record<string, string> = {
  submitted: "Waiting for you",
  under_review: "Under review",
  new: "Waiting for you",
  more_information_required: "Waiting for the buyer",
  qualified: "Qualified, ready to convert",
  converted: "Converted",
  declined: "Declined",
  spam: "Spam",
  draft: "Draft (not submitted)",
};

/** What buyers submit arrives here: open a request to read it, reply to the buyer and, when ready, open the transaction. */
export default async function AdminBuyerRequestsPage() {
  await requirePortalAccess("admin");
  const ready = await tryConnectMongo();
  let rows: Array<{ id: string; reference: string; product: string; company: string; status: string; date: string; from: string }> = [];
  if (ready) {
    const { PurchaseRequest } = await import("@/models");
    const docs = await PurchaseRequest.find({ status: { $ne: "draft" } }).sort({ createdAt: -1 }).limit(100).lean();
    rows = docs.map((d) => ({
      id: String(d._id),
      reference: d.reference,
      product: d.productName,
      company: d.contactCompany ?? "—",
      from: d.channel === "agent" ? "Agent" : d.channel === "broker" ? "Broker" : "Buyer",
      status: d.status,
      date: d.createdAt ? new Date(d.createdAt).toLocaleDateString() : "",
    }));
  }
  const open = rows.filter((r) => OPEN.includes(r.status));
  const rest = rows.filter((r) => !OPEN.includes(r.status));

  const table = (items: typeof rows) => (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-[var(--line)] text-left text-xs text-[var(--stone)]">
          <th className="py-2">Reference</th>
          <th>Product</th>
          <th>Company</th>
          <th>From</th>
          <th>Status</th>
          <th>Date</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {items.map((r) => (
          <tr key={r.id} className="border-b border-[var(--line)]">
            <td className="py-2">
              <Link className="font-medium text-[var(--navy)] underline" href={`/admin/buyer-requests/${r.id}`}>
                {r.reference}
              </Link>
            </td>
            <td>{r.product}</td>
            <td>{r.company}</td>
            <td>{r.from}</td>
            <td>{STATUS_LABEL[r.status] ?? r.status.replace(/_/g, " ")}</td>
            <td>{r.date}</td>
            <td className="py-2 text-right">
              <Link className="btn btn-primary text-xs" href={`/admin/buyer-requests/${r.id}`}>
                {OPEN.includes(r.status) ? "Open and decide" : "View"}
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <PortalPage title="Order intake" description="What buyers, agents and brokers submit arrives here, whichever portal it comes from. Press Open and decide on a request: there you can reply to the buyer, qualify it, decline it, or convert it into a transaction.">
      <div className="space-y-6">
        <section className="rounded-lg border border-[var(--line)] bg-white p-5">
          <h2 className="font-semibold text-[var(--navy)]">Open ({open.length})</h2>
          {open.length ? table(open) : <p className="mt-2 text-sm text-[var(--stone)]">Nothing is waiting.</p>}
        </section>
        {rest.length ? (
          <section className="rounded-lg border border-[var(--line)] bg-white p-5">
            <h2 className="font-semibold text-[var(--navy)]">Closed</h2>
            {table(rest)}
          </section>
        ) : null}
      </div>
    </PortalPage>
  );
}
