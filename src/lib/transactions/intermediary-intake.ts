import { Types } from "mongoose";
import { generateLeadReference } from "@/lib/leads/persist";
import { normalizeCompanyName } from "@/lib/db/ids";
import type { PurchaseRequestStatus } from "@/models/PurchaseRequest";

function countryCode(value: string | undefined): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "XX";
  return trimmed.slice(0, 2).toUpperCase();
}

/**
 * The end buyer an agent or broker named becomes a buyer account waiting for verification
 * (client, 2026-12-02: "Yes they could"). The account has no login yet: Finekarts verifies it, and the buyer registers later.
 *
 * Isolation: the request is never put into an account that belongs to somebody else. A buyer that is already registered
 * (or was started by another agent or broker) never receives an intermediary's request in its own portal. The intermediary
 * gets its own waiting account, and Finekarts sees the possible duplicate and decides about merging.
 */
export async function findOrCreatePendingBuyerOrganization(input: { legalName: string; country?: string; createdByUserId?: string }) {
  const { Organization } = await import("@/models");
  const normalized = normalizeCompanyName(input.legalName) || "buyer";
  const sameName = await Organization.find({ type: "buyer", normalizedLegalName: normalized, deletedAt: null }).limit(20);
  const mine = sameName.find(
    (o: { status?: string; onboardingStatus?: string; createdByUserId?: unknown }) =>
      o.status === "pending" && o.onboardingStatus === "invited" && input.createdByUserId && String(o.createdByUserId ?? "") === String(input.createdByUserId),
  );
  if (mine) return { organization: mine, created: false };
  const organization = await Organization.create({
    duplicateReviewFlag: sameName.length > 0,
    type: "buyer",
    legalName: input.legalName,
    normalizedLegalName: normalized,
    country: countryCode(input.country),
    status: "pending",
    onboardingStatus: "invited",
    createdByUserId: input.createdByUserId,
  });
  return { organization, created: true };
}

type DealLike = {
  _id: unknown;
  reference: string;
  channel: "agent" | "broker";
  submittedByUserId: unknown;
  buyerCompanyName: string;
  buyerContactName?: string;
  buyerEmail?: string;
  buyerPhone?: string;
  buyerCountry?: string;
  supplierCompanyName?: string;
  supplierContactName?: string;
  productName: string;
  quantity?: string;
  notes?: string;
  documentType: "loi" | "icpo";
};

/**
 * An agent or broker submission becomes a normal request in the Order Desk inbox, next to the buyers' own requests.
 * From there it follows the same steps: reply, qualify, convert to a stage 1 transaction, forward to the supplier.
 */
export async function openRequestFromIntermediaryDeal(deal: DealLike) {
  const { PurchaseRequest } = await import("@/models");
  const { organization, created } = await findOrCreatePendingBuyerOrganization({
    legalName: deal.buyerCompanyName,
    country: deal.buyerCountry,
    createdByUserId: String(deal.submittedByUserId),
  });
  // The supplier the broker introduced stays on the broker's own submission and is shown to managers only.
  // It must never be written into the request: the buyer reads that.
  const notes = deal.notes ?? "";

  const { matchProductByName } = await import("@/lib/products/resolve");
  const product = await matchProductByName(deal.productName);
  const request = await PurchaseRequest.create({
    ...(product ? { productId: new Types.ObjectId(product.id) } : {}),
    reference: generateLeadReference(deal.channel === "agent" ? "AR" : "BKR"),
    organizationId: organization._id,
    submittedByUserId: deal.submittedByUserId,
    source: deal.channel === "agent" ? "agent_portal" : "broker_portal",
    channel: deal.channel,
    agentDealId: deal._id,
    submissionKind: deal.documentType === "loi" ? "loi_upload" : "icpo_upload",
    status: "submitted" satisfies PurchaseRequestStatus,
    contactCompany: deal.buyerCompanyName,
    contactName: deal.buyerContactName,
    contactEmail: deal.buyerEmail,
    contactPhone: deal.buyerPhone,
    destinationCountry: deal.buyerCountry && deal.buyerCountry.trim().length === 2 ? deal.buyerCountry : undefined,
    productName: deal.productName,
    quantity: deal.quantity,
    notes: notes || undefined,
    lockedAt: new Date(),
  });
  return { request, organization, buyerAccountCreated: created };
}

/** What the agent or broker sees follows what the desk decides on the request. */
export function dealStatusForAction(action: string): "under_review" | "accepted" | "declined" | "more_information_required" | undefined {
  switch (action) {
    case "qualify":
      return "under_review";
    case "convert":
      return "accepted";
    case "decline":
    case "spam":
      return "declined";
    case "more_info":
      return "more_information_required";
    default:
      return undefined;
  }
}
