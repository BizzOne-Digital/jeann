import { assertSkipStepOne } from "@/lib/transactions/step-service";
import { Types } from "mongoose";
import {
  allocateSupplierPurchaseTransactionNumber,
  stageTwoNumber,
} from "@/lib/transactions/number";
import { findProcurementTransition } from "@/lib/transactions/procurement-workflow";
import { money, mulMoney } from "@/lib/finance/money";
import { notifyUser, notifyAdmins } from "@/lib/notifications/service";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";
import type { TransactionWorkflowStatus } from "@/models/Transaction";
import type { CommercialTermsLean } from "@/models/CommercialTerms";
import type { Permission } from "@/lib/authorization/permissions";
import { hasPermission } from "@/lib/authorization/permissions";
import { SUPPLIER_WORKFLOW_STEPS } from "@/lib/workflows/transitions";

/**
 * The matching supplier order (stage 2): the buyer order number (stage 1, ending FB) with the ending FS, so the two
 * orders carry the same number and the ending tells the portals apart. A second supplier order for the same buyer
 * order, if ever needed, gets FS2, FS3 and so on.
 */
async function allocateMirroredSupplierNumber(buyerNumber: string): Promise<string> {
  const { Transaction } = await import("@/models");
  const stageTwo = stageTwoNumber(buyerNumber);
  for (let n = 1; n < 50; n++) {
    const candidate = n === 1 ? stageTwo : `${stageTwo}${n}`;
    const exists = await Transaction.findOne({ transactionNumber: candidate }).select("_id").lean();
    if (!exists) return candidate;
  }
  throw new Error("Unable to allocate a supplier order number");
}

export async function createProcurementTransaction(input: {
  supplierOrganizationId: string;
  actorUserId: string;
  sourceSupplierOfferId?: string;
  assignedTradeManagerId?: string;
  productId?: string;
  productName?: string;
  internalNotes?: string;
  /** The buyer order this supplier order is bought for (back-to-back). Product, quantity, quality, ports, Incoterm and terms are copied exactly; the price is not. */
  buyerTransactionId?: string;
}) {
  await tryConnectMongo();
  const {
    Transaction,
    WorkflowStep,
    WorkflowTemplate,
    Organization,
    SupplierOffer,
    ProcurementTerms,
    CommercialTerms,
  } = await import("@/models");

  const supplierOrg = await Organization.findById(input.supplierOrganizationId);
  if (!supplierOrg || supplierOrg.type !== "supplier") throw new Error("invalid_supplier");
  if (supplierOrg.status !== "verified" || supplierOrg.onboardingStatus !== "approved") {
    throw new Error("supplier_not_approved");
  }

  let offer = null;
  if (input.sourceSupplierOfferId) {
    offer = await SupplierOffer.findById(input.sourceSupplierOfferId);
    if (!offer || offer.status !== "qualified") throw new Error("offer_not_qualified");
    if (String(offer.organizationId) !== input.supplierOrganizationId) {
      throw new Error("offer_org_mismatch");
    }
  }

  let buyerTx: { _id: Types.ObjectId; transactionNumber: string; traceDigits?: string } | null = null;
  let buyerTerms: CommercialTermsLean | null = null;
  if (input.buyerTransactionId) {
    if (!Types.ObjectId.isValid(input.buyerTransactionId)) throw new Error("buyer_transaction_not_found");
    buyerTx =(await Transaction.findOne({
      _id: input.buyerTransactionId,
      side: "buyer",
      deletedAt: null,
    })
      .select("transactionNumber traceDigits")
      .lean()) as { _id: Types.ObjectId; transactionNumber: string; traceDigits?: string } | null;
    if (!buyerTx) throw new Error("buyer_transaction_not_found");
    const already = await Transaction.findOne({ linkedTransactionId: buyerTx._id, side: "supplier", deletedAt: null })
      .select("_id")
      .lean();
    if (already) throw new Error("supplier_order_already_exists");
    buyerTerms = (await CommercialTerms.findOne({ transactionId: buyerTx._id })
      .sort({ version: -1 })
      .lean()) as unknown as CommercialTermsLean | null;
  }

  // The supplier order keeps the buyer's order number, ending FS instead of FB, so the two orders are easy to tell apart.
  const transactionNumber = buyerTx
    ? await allocateMirroredSupplierNumber(buyerTx.transactionNumber)
    : await allocateSupplierPurchaseTransactionNumber();
  const template = await WorkflowTemplate.findOne({
    key: "supplier_default_v1",
    version: 1,
  }).lean();

  const finekartsOrg = await Organization.findOne({ type: "internal" }).lean();

  const tx = await Transaction.create({
    transactionNumber,
    // The supplier order carries the same admin-only digits as the buyer order it is linked to.
    ...(buyerTx?.traceDigits ? { traceDigits: buyerTx.traceDigits, traceNumber: `${transactionNumber}-${buyerTx.traceDigits}` } : {}),
    transactionType: "supplier_purchase",
    side: "supplier",
    organizationId: new Types.ObjectId(input.supplierOrganizationId),
    counterpartyOrgId: finekartsOrg?._id,
    sourceSupplierOfferId: offer?._id,
    linkedTransactionId: buyerTx?._id,
    productId:
      buyerTerms?.productId ??
      offer?.productId ??
      (input.productId ? new Types.ObjectId(input.productId) : undefined),
    status: "active",
    workflowStatus: "offer_pending",
    currentStepKey: "supplier_sco_fco",
    templateId: template?._id,
    assignedTradeManagerId: input.assignedTradeManagerId
      ? new Types.ObjectId(input.assignedTradeManagerId)
      : new Types.ObjectId(input.actorUserId),
    createdBy: new Types.ObjectId(input.actorUserId),
    internalNotes: input.internalNotes,
    submittedAt: new Date(),
  });

  for (const step of SUPPLIER_WORKFLOW_STEPS) {
    await WorkflowStep.create({
      transactionId: tx._id,
      key: step.key,
      order: step.order,
      title: step.title,
      status: step.order === 1 ? "ready" : "not_started",
      locked: false,
    });
  }

  // Whatever documents the buyer already asked Finekarts for are asked from the supplier too.
  if (buyerTx) {
    const { copyRequestedDocumentsToSupplierOrder } = await import("@/lib/transactions/requested-documents-service");
    await copyRequestedDocumentsToSupplierOrder({
      buyerTransactionId: buyerTx._id,
      supplierTransactionId: tx._id,
      supplierOrganizationId: new Types.ObjectId(input.supplierOrganizationId),
      userId: input.actorUserId,
    });
    // An inspection at the loading port that the buyer already asked for (and Finekarts granted) asks the supplier for its report.
    const { openInspectionReportsOnSupplierOrder } = await import("@/lib/transactions/inspection-service");
    await openInspectionReportsOnSupplierOrder(buyerTx._id, input.actorUserId);
  }

  // Back-to-back: the quantity is the buyer's quantity, so the total uses it too.
  const qty = buyerTerms?.quantity
    ? money(buyerTerms.quantity.toString())
    : offer?.availableQuantity
      ? money(offer.availableQuantity.replace(/[^\d.]/g, "") || "0")
      : money("0");
  const unitPrice = offer?.price ? money(offer.price.replace(/[^\d.]/g, "") || "0") : money("0");
  const total = mulMoney(qty, unitPrice);

  const bt = buyerTerms;
  await ProcurementTerms.create({
    transactionId: tx._id,
    organizationId: new Types.ObjectId(input.supplierOrganizationId),
    // Back-to-back: everything except the price mirrors the buyer order.
    productId: bt?.productId ?? offer?.productId,
    productName: bt?.productName ?? offer?.productName ?? input.productName ?? "Product",
    specificationVersionId: bt?.specificationVersionId,
    productOrigin: bt?.productOrigin ?? offer?.origin,
    quantity: bt?.quantity ?? Types.Decimal128.fromString(qty.toString()),
    quantityUnit: bt?.quantityUnit ?? offer?.unit ?? "MT",
    quantityTolerance: bt?.quantityTolerance,
    currency: bt?.currency ?? offer?.currency ?? "USD",
    procurementUnitPrice: Types.Decimal128.fromString(unitPrice.toString()),
    procurementTotal: Types.Decimal128.fromString(total.toString()),
    incoterm: bt?.incoterm ?? offer?.incoterm ?? "FOB",
    namedPortPlace: bt?.namedPortPlace,
    loadingPort: bt?.loadingPort ?? offer?.loadingPort,
    destinationPlace: bt?.destinationPort,
    packaging: bt?.packaging ?? offer?.packaging,
    inspection: bt?.inspectionCompany ?? offer?.inspectionAvailability,
    shipmentSchedule: bt?.shipmentSchedule,
    paymentProposal: bt?.paymentProposal,
    proposedBankingInstrument: bt?.bankingInstrumentProposal,
    version: 1,
    approvalStatus: "draft",
  });

  if (offer) {
    offer.status = "converted";
    offer.convertedProcurementTransactionId = tx._id;
    await offer.save();
  }

  await writeAuditEvent({
    action: "procurement.created",
    targetType: "transaction",
    targetId: String(tx._id),
    actorUserId: input.actorUserId,
    organizationId: input.supplierOrganizationId,
    result: "success",
    metadata: { transactionNumber },
  });

  await notifyUser({
    userId: input.actorUserId,
    type: "procurement_created",
    title: "Procurement transaction created",
    body: `Transaction ${transactionNumber} created.`,
    href: `/portal/supplier/transactions/${tx._id}`,
  });

  return tx;
}

export async function transitionProcurementTransaction(input: {
  transactionId: string;
  toStatus: TransactionWorkflowStatus;
  actorUserId: string;
  permissions: Permission[];
  comment?: string;
  supplierVisibleComment?: string;
  reason?: string;
}) {
  await tryConnectMongo();
  const { Transaction } = await import("@/models");
  const tx = await Transaction.findById(input.transactionId);
  if (!tx || tx.deletedAt) throw new Error("not_found");
  if (tx.transactionType !== "supplier_purchase") throw new Error("not_procurement");

  const transition = findProcurementTransition(tx.workflowStatus, input.toStatus);
  if (!transition) throw new Error("invalid_transition");
  if (!hasPermission(input.permissions, transition.permission)) {
    throw new Error("forbidden");
  }
  if (transition.requiresReason && !input.reason?.trim()) throw new Error("reason_required");
  if (transition.requiresComment && !input.comment?.trim()) throw new Error("comment_required");

  const before = tx.workflowStatus;
  tx.workflowStatus = input.toStatus;

  if (input.toStatus === "on_hold") {
    tx.status = "on_hold";
    tx.holdReason = input.reason;
  } else if (input.toStatus === "cancelled" || input.toStatus === "declined") {
    tx.status = "cancelled";
    tx.cancellationReason = input.reason;
    tx.closedAt = new Date();
  } else if (input.toStatus === "contract_executed") {
    tx.status = "completed";
  } else if (input.toStatus === "instrument_issuance_requested") {
    tx.status = "completed";
  } else {
    tx.status = "active";
  }

  if (input.supplierVisibleComment?.trim()) tx.supplierVisibleNotes = input.supplierVisibleComment.trim();
  await tx.save();

  await writeAuditEvent({
    action: "procurement.status_transition",
    targetType: "transaction",
    targetId: String(tx._id),
    actorUserId: input.actorUserId,
    organizationId: String(tx.organizationId),
    result: "success",
    metadata: { from: before, to: input.toStatus, reason: input.reason },
  });

  return tx;
}

export async function skipProcurementOffer(input: {
  transactionId: string;
  actorUserId: string;
  permissions: Permission[];
  reason: string;
  approverUserId?: string;
}) {
  await tryConnectMongo();
  const { Transaction } = await import("@/models");
  const tx = await Transaction.findById(input.transactionId);
  if (!tx || tx.transactionType !== "supplier_purchase") throw new Error("not_found");
  if (!hasPermission(input.permissions, "transactions:approve")) throw new Error("forbidden");
  if (!input.reason?.trim() || input.reason.trim().length < 8) throw new Error("reason_required");
  await assertSkipStepOne({
    tx,
    actorUserId: input.actorUserId,
    approverUserId: input.approverUserId ?? "",
    reason: input.reason,
  });

  tx.offerSkipped = true;
  tx.offerSkipReason = input.reason;
  tx.offerSkipApprovedByUserId = new Types.ObjectId(
    input.approverUserId ?? input.actorUserId,
  );
  tx.offerSkippedAt = new Date();
  tx.workflowStatus = "icpo_draft";
  tx.currentStepKey = "finekarts_icpo";
  await tx.save();

  const { WorkflowStep } = await import("@/models");
  await WorkflowStep.updateOne(
    { transactionId: tx._id, key: "supplier_sco_fco" },
    { $set: { status: "skipped", skipReason: input.reason, locked: true } },
  );
  await WorkflowStep.updateOne(
    { transactionId: tx._id, key: "finekarts_icpo", status: "not_started" },
    { $set: { status: "ready" } },
  );

  await writeAuditEvent({
    action: "procurement.offer_skipped",
    targetType: "transaction",
    targetId: String(tx._id),
    actorUserId: input.actorUserId,
    organizationId: String(tx.organizationId),
    result: "success",
    metadata: { reason: input.reason },
  });

  return tx;
}
