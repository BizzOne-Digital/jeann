import { Types } from "mongoose";
import { generateLeadReference } from "@/lib/leads/persist";
import { allocateProductOrderNumber, parseProductOrderNumber, withIncoterm } from "@/lib/transactions/number";
import { hashIp } from "@/lib/db/ids";
import { money, mulMoney } from "@/lib/finance/money";
import { notifyAdmins } from "@/lib/notifications/service";
import { getEnv } from "@/lib/config/env";
import { notifyIntermediaryDecision } from "@/lib/email/intermediary-notifications";
import { dealStatusForAction } from "@/lib/transactions/intermediary-intake";
import { writeAuditEvent } from "@/lib/audit/log";
import { isMongoConfigured, tryConnectMongo } from "@/lib/db/mongoose";
import type { PurchaseRequestStatus } from "@/models/PurchaseRequest";

const EDITABLE_STATUSES: PurchaseRequestStatus[] = ["draft", "more_information_required"];

export async function createBuyerRequestDraft(input: {
  organizationId: string;
  userId: string;
  data: Record<string, unknown>;
}) {
  await tryConnectMongo();
  const { PurchaseRequest } = await import("@/models");

  // A product with a code gives the order its number (for example RSO-CIF-000123-26).
  let reference = "";
  if (input.data.productId && Types.ObjectId.isValid(String(input.data.productId))) {
    const { Product } = await import("@/models");
    const product = await Product.findOne({ _id: String(input.data.productId), deletedAt: null }).select("code").lean();
    if (product?.code) {
      const incoterm = String(input.data.incoterm ?? "CIF").toUpperCase() === "FOB" ? "FOB" : "CIF";
      reference = await allocateProductOrderNumber(product.code, incoterm);
    }
  }
  if (!reference) reference = generateLeadReference("BR");
  const doc = await PurchaseRequest.create({
    reference,
    organizationId: new Types.ObjectId(input.organizationId),
    submittedByUserId: new Types.ObjectId(input.userId),
    source: "buyer_portal",
    status: "draft",
    productName: String(input.data.productName ?? "Unspecified product"),
    ...mapRequestFields(input.data),
  });

  return doc;
}

function mapRequestFields(data: Record<string, unknown>) {
  return {
    productId: data.productId ? new Types.ObjectId(String(data.productId)) : undefined,
    productCategoryId: data.productCategoryId
      ? new Types.ObjectId(String(data.productCategoryId))
      : undefined,
    specificationVersionId: data.specificationVersionId
      ? new Types.ObjectId(String(data.specificationVersionId))
      : undefined,
    requestedSpecification: data.requestedSpecification
      ? String(data.requestedSpecification)
      : undefined,
    quantity: data.quantity ? String(data.quantity) : undefined,
    unit: data.unit ? String(data.unit) : undefined,
    submissionKind: data.submissionKind
      ? (String(data.submissionKind) as import("@/models/PurchaseRequest").PurchaseRequestSubmissionKind)
      : undefined,
    quantityTolerance: data.quantityTolerance ? String(data.quantityTolerance) : undefined,
    monthlyRequirement: data.monthlyRequirement ? String(data.monthlyRequirement) : undefined,
    contractDuration: data.contractDuration ? String(data.contractDuration) : undefined,
    originPreference: data.originPreference ? String(data.originPreference) : undefined,
    destinationCountry: data.destinationCountry ? String(data.destinationCountry) : undefined,
    destinationPort: data.destinationPort ? String(data.destinationPort) : undefined,
    loadingPort: data.loadingPort ? String(data.loadingPort) : undefined,
    incoterm: data.incoterm ? String(data.incoterm) : undefined,
    namedPortPlace: data.namedPortPlace ? String(data.namedPortPlace) : undefined,
    packaging: data.packaging ? String(data.packaging) : undefined,
    inspection: data.inspection ? String(data.inspection) : undefined,
    paymentPreference: data.paymentPreference ? String(data.paymentPreference) : undefined,
    paymentTermId: data.paymentTermId ? String(data.paymentTermId) : undefined,
    iccCode: data.iccCode ? String(data.iccCode) : undefined,
    timeline: data.timeline ? String(data.timeline) : undefined,
    requiredDocuments: Array.isArray(data.requiredDocuments)
      ? data.requiredDocuments.map(String)
      : undefined,
    notes: data.notes ? String(data.notes) : undefined,
    message: data.message ? String(data.message) : undefined,
    pricePerMt: typeof data.pricePerMt === "number" ? data.pricePerMt : undefined,
    contractYears: typeof data.contractYears === "number" ? data.contractYears : undefined,
    contractTotal: typeof data.contractTotal === "number" ? data.contractTotal : undefined,
  };
}

export async function updateBuyerRequestDraft(
  requestId: string,
  organizationId: string,
  data: Record<string, unknown>,
) {
  await tryConnectMongo();
  const { PurchaseRequest } = await import("@/models");
  const doc = await PurchaseRequest.findOne({
    _id: requestId,
    organizationId: new Types.ObjectId(organizationId),
    status: { $in: EDITABLE_STATUSES },
  });
  if (!doc) throw new Error("request_not_editable");

  // Only the fields that were sent are changed, so a partial update never clears the others.
  const fields = mapRequestFields(data) as Record<string, unknown>;
  for (const key of Object.keys(fields)) if (fields[key] === undefined) delete fields[key];
  Object.assign(doc, fields);
  if (data.productName) doc.productName = String(data.productName);
  // The Incoterm is part of the order number, so it follows the buyer's choice until submitted.
  if (doc.status === "draft" && data.incoterm && parseProductOrderNumber(doc.reference)) {
    doc.reference = withIncoterm(doc.reference, String(data.incoterm));
  }
  await doc.save();
  return doc;
}

export async function submitBuyerRequest(input: {
  requestId: string;
  organizationId: string;
  userId: string;
  ipHash?: string;
}) {
  await tryConnectMongo();
  const { PurchaseRequest } = await import("@/models");
  const doc = await PurchaseRequest.findOne({
    _id: input.requestId,
    organizationId: new Types.ObjectId(input.organizationId),
    status: { $in: EDITABLE_STATUSES },
  });
  if (!doc) throw new Error("request_not_editable");

  if (!doc.productName?.trim()) throw new Error("incomplete_request");

  const kind = doc.submissionKind ?? "rfq_legacy";
  if (kind === "icpo_form") {
    if (
      !doc.quantity?.trim() ||
      !doc.destinationPort?.trim() ||
      !doc.incoterm ||
      !doc.pricePerMt ||
      !doc.requestedSpecification?.trim() ||
      !doc.packaging?.trim()
    ) {
      throw new Error("incomplete_request");
    }
    if (!["FOB", "CIF"].includes(doc.incoterm.toUpperCase())) {
      throw new Error("invalid_incoterm");
    }
  }
  // A LOI states the intent: product, quantity, port and incoterm. Price and packaging are agreed later.
  if (kind === "loi_form") {
    if (!doc.quantity?.trim() || !doc.destinationPort?.trim() || !doc.incoterm) {
      throw new Error("incomplete_request");
    }
    if (!["FOB", "CIF"].includes(doc.incoterm.toUpperCase())) {
      throw new Error("invalid_incoterm");
    }
  }
  if (kind === "icpo_upload" || kind === "loi_upload") {
    if (!doc.attachments?.length) throw new Error("attachment_required");
  }

  doc.status = "submitted";
  doc.lockedAt = new Date();
  doc.ipHash = input.ipHash ?? hashIp(undefined);
  await doc.save();

  await notifyAdmins({
    type: "buyer_request_submitted",
    title: "Buyer purchase request submitted",
    body: `${doc.productName} — ${doc.reference}`,
    href: `/admin/buyer-requests/${doc._id}`,
    emailSubject: `New buyer request ${doc.reference} — ${doc.productName}`,
    emailText: [
      `A buyer submitted request ${doc.reference}.`,
      "",
      `Company: ${doc.contactCompany ?? "n/a"}`,
      `Product: ${doc.productName}${doc.quantity ? `, ${doc.quantity} ${doc.unit ?? ""}`.trimEnd() : ""}`,
      "",
      "Open it to read the details and reply to the buyer:",
      `${getEnv().APP_URL.replace(/\/$/, "")}/admin/buyer-requests/${doc._id}`,
    ].join("\n"),
  });

  return doc;
}

export async function reviewBuyerRequest(input: {
  requestId: string;
  action: "qualify" | "decline" | "more_info" | "spam" | "convert";
  actorUserId: string;
  comment?: string;
  reason?: string;
}) {
  await tryConnectMongo();
  const { PurchaseRequest } = await import("@/models");
  const doc = await PurchaseRequest.findById(input.requestId);
  if (!doc) throw new Error("not_found");
  // A draft is still the buyer's own work in progress. Staff review requests the buyer has submitted.
  if (doc.status === "draft") throw new Error("not_submitted");

  // The decision is written with a targeted update, not by saving the whole document: a request created by an older
  // version of the platform must never be blocked by an unrelated old field failing validation.
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  switch (input.action) {
    case "qualify":
      set.status = "qualified";
      if (input.comment !== undefined) set.reviewComments = input.comment;
      break;
    case "decline":
      if (!input.reason?.trim()) throw new Error("reason_required");
      set.status = "declined";
      set.declineReason = input.reason;
      break;
    case "more_info":
      if (!input.comment?.trim()) throw new Error("comment_required");
      set.status = "more_information_required";
      set.reviewComments = input.comment;
      unset.lockedAt = 1;
      break;
    case "spam":
      set.status = "spam";
      break;
    case "convert":
      if (doc.status !== "qualified") throw new Error("must_be_qualified");
      break;
    default:
      throw new Error("invalid_action");
  }

  if (Object.keys(set).length || Object.keys(unset).length) {
    await PurchaseRequest.updateOne({ _id: doc._id }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) });
    Object.assign(doc, set);
  }

  // A request that an agent or broker brought: they see the decision on their own submission.
  if (doc.agentDealId) {
    const status = dealStatusForAction(input.action);
    if (status) {
      const { AgentDeal, User } = await import("@/models");
      const note = input.comment || input.reason || undefined;
      await AgentDeal.updateOne({ _id: doc.agentDealId }, { $set: { status, ...(note ? { staffNotes: note } : {}) } });
      // A failed email must never undo the decision.
      try {
        const deal = await AgentDeal.findById(doc.agentDealId).lean();
        const user = deal ? await User.findById(deal.submittedByUserId).select("email name").lean() : null;
        if (deal && user?.email) {
          await notifyIntermediaryDecision({
            email: user.email,
            name: user.name,
            kind: deal.channel,
            reference: deal.reference,
            status,
            note,
          });
        }
      } catch (err) {
        console.error("Could not email the agent or broker about", doc.reference, err);
      }
    }
  }
  return doc;
}

export async function deleteBuyerRequestDraft(requestId: string, organizationId: string) {
  await tryConnectMongo();
  const { PurchaseRequest } = await import("@/models");
  const result = await PurchaseRequest.deleteOne({
    _id: requestId,
    organizationId: new Types.ObjectId(organizationId),
    status: "draft",
  });
  if (result.deletedCount === 0) throw new Error("not_found");
}
