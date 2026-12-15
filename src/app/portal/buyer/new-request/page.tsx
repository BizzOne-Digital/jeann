import { requirePortalAccess } from "@/lib/auth/portal-access";
import { getBuyerOrganizationId } from "@/lib/auth/buyer-org";
import { isMongoConfigured, tryConnectMongo } from "@/lib/db/mongoose";
import { PortalPage } from "@/components/portal/PortalPage";
import { getPortalNotices } from "@/lib/content/portal-notices-server";
import { BuyerPurchaseOrderWorkspace, type BuyerRequestInitial } from "@/components/portal/BuyerPurchaseOrderWorkspace";

export const dynamic = "force-dynamic";

export default async function NewRequestPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const session = await requirePortalAccess("buyer");
  const { edit } = await searchParams;
  const notices = await getPortalNotices();

  // Finekarts asked for more information: the buyer reopens that same request, changes it and submits it again.
  let initial: BuyerRequestInitial | undefined;
  if (edit && /^[a-f0-9]{24}$/i.test(edit) && isMongoConfigured()) {
    await tryConnectMongo();
    const orgId = await getBuyerOrganizationId(session);
    if (orgId) {
      const { PurchaseRequest } = await import("@/models");
      const doc = await PurchaseRequest.findOne({ _id: edit, organizationId: orgId, status: { $in: ["draft", "more_information_required"] } }).lean();
      if (doc) {
        initial = {
          id: String(doc._id),
          reference: doc.reference,
          staffMessage: doc.status === "more_information_required" ? doc.reviewComments : undefined,
          productName: doc.productName,
          productId: doc.productId ? String(doc.productId) : undefined,
          specificationVersionId: doc.specificationVersionId ? String(doc.specificationVersionId) : undefined,
          quantity: doc.quantity,
          destinationPort: doc.destinationPort,
          destinationCountry: doc.destinationCountry,
          incoterm: doc.incoterm === "FOB" ? "FOB" : "CIF",
          pricePerMt: doc.pricePerMt !== undefined && doc.pricePerMt !== null ? String(doc.pricePerMt) : undefined,
          requestedSpecification: doc.requestedSpecification,
          packaging: doc.packaging,
          paymentTermId: doc.paymentTermId,
          notes: doc.notes,
          submissionKind: doc.submissionKind,
        };
      }
    }
  }

  return (
    <PortalPage
      title={initial ? `Reply on ${initial.reference}` : "New transaction"}
      description="Start a transaction by submitting a LOI or an ICPO, or by uploading your LOI, ICPO or PO. After review, Finekarts opens the transaction and sends you the PSA and the LC wording to sign. Once both parties have signed, you receive a copy of the contract together with the Proforma Invoice. Everything for this transaction is kept in its own Documents tab."
    >
      <BuyerPurchaseOrderWorkspace initial={initial} notices={notices} />
    </PortalPage>
  );
}
