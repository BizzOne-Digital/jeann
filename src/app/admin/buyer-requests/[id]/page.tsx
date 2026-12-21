import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePortalAccess } from "@/lib/auth/portal-access";
import { PortalPage } from "@/components/portal/PortalPage";
import { BuyerRequestReview } from "@/components/admin/BuyerRequestReview";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const dynamic = "force-dynamic";

function Row({ label, value }: { label: string; value?: string | number | null }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[180px_1fr]">
      <dt className="text-xs text-[var(--stone)]">{label}</dt>
      <dd className="whitespace-pre-line text-sm">{String(value)}</dd>
    </div>
  );
}

/** One buyer request in full, with the reply tools: ask for more information, qualify, decline or convert. */
export default async function AdminBuyerRequestPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePortalAccess("admin");
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/i.test(id)) notFound();
  const ready = await tryConnectMongo();
  if (!ready) return <p className="text-sm text-[var(--stone)]">The database is not connected.</p>;
  const { PurchaseRequest } = await import("@/models");
  const r = await PurchaseRequest.findById(id).lean();
  if (!r) notFound();
  const { AgentDeal } = await import("@/models");
  const deal = r.agentDealId ? await AgentDeal.findById(r.agentDealId).select("supplierCompanyName supplierContactName").lean() : null;

  return (
    <PortalPage title={`Request ${r.reference}`} description="Read what the buyer submitted, then reply or move it forward.">
      <div className="space-y-6">
        <p className="text-sm">
          <Link className="underline" href="/admin/buyer-requests">
            Back to all buyer requests
          </Link>
        </p>
        <section className="rounded-lg border border-[var(--line)] bg-white p-5">
          <h2 className="font-semibold text-[var(--navy)]">What the buyer submitted</h2>
          <dl className="mt-2 divide-y divide-[var(--line)]">
            <Row label="Company" value={r.contactCompany} />
            <Row label="Contact" value={[r.contactName, r.contactEmail, r.contactPhone].filter(Boolean).join(" · ")} />
            <Row label="Product" value={r.productName} />
            <Row label="Quantity" value={r.quantity ? `${r.quantity} ${r.unit ?? ""}`.trim() : undefined} />
            <Row label="Price per MT" value={r.pricePerMt} />
            <Row label="Incoterm" value={r.incoterm} />
            <Row label="Loading port" value={r.loadingPort} />
            <Row label="Destination" value={[r.destinationPort, r.destinationCountry].filter(Boolean).join(", ")} />
            <Row label="Payment" value={r.paymentPreference} />
            <Row label="Packaging" value={r.packaging} />
            <Row label="Specification" value={r.requestedSpecification} />
            <Row label="Notes for the trade desk" value={r.notes} />
            <Row label="Message" value={r.message} />
            <Row label="Attachments" value={r.attachments?.length ? `${r.attachments.length} file(s)` : undefined} />
            <Row label="Submitted as" value={(r.submissionKind ?? "").replace(/_/g, " ")} />
            <Row label="Supplier the broker introduced (managers only)" value={[deal?.supplierCompanyName, deal?.supplierContactName].filter(Boolean).join(" · ")} />
            <Row label="Came from" value={r.channel === "agent" ? "Buying portal: Agent" : r.channel === "broker" ? "Buying portal: Broker" : "Buying portal: Buyer"} />
          </dl>
          {r.agentDealId ? (
            <p className="mt-3 text-sm">
              <a className="underline" href={`/api/admin/agent-deals/${String(r.agentDealId)}/file`}>
                Open the LOI or ICPO file the {r.channel} posted
              </a>
              {". The buyer account was added as waiting for verification, so check it under Organizations before you convert."}
            </p>
          ) : null}
        </section>
        <BuyerRequestReview
          requestId={id}
          status={r.status}
          lastMessage={r.status === "more_information_required" || r.status === "qualified" ? r.reviewComments : undefined}
          convertedTransactionId={r.convertedTransactionId ? String(r.convertedTransactionId) : undefined}
        />
      </div>
    </PortalPage>
  );
}
