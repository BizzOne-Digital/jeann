import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";

/**
 * When an order arrives, the order desk has to know which verified suppliers it can be forwarded to, so nothing waits in a
 * queue (client, 2026-12-01). Every order starts in the buyer portal (stage 1) and ends in the supplier portal (stage 2):
 * forwarding is the step between the two.
 */

export type SupplierCandidate = {
  id: string;
  legalName: string;
  country: string;
  /** True when the supplier has been recorded as supplying the ordered product. */
  suppliesProduct: boolean;
};

/** Verified suppliers first when they supply the ordered product, then the other verified suppliers. Pure, so it can be tested. */
export function rankSuppliers(
  suppliers: Array<{ id: string; legalName: string; country: string; suppliedProductIds?: string[] }>,
  productId: string | undefined,
): SupplierCandidate[] {
  const rows = suppliers.map((s) => ({
    id: s.id,
    legalName: s.legalName,
    country: s.country,
    suppliesProduct: Boolean(productId && (s.suppliedProductIds ?? []).includes(productId)),
  }));
  return rows.sort((a, b) => Number(b.suppliesProduct) - Number(a.suppliesProduct) || a.legalName.localeCompare(b.legalName));
}

export type ForwardView = {
  transactionId: string;
  transactionNumber: string;
  productName: string;
  /** The supplier order (stage 2) when the order has already been forwarded. */
  supplierOrder: { id: string; transactionNumber: string; supplierName: string } | null;
  candidates: SupplierCandidate[];
  matchingCount: number;
};

/** Everything the order desk needs to forward one buyer order. Returns null when it is not a buyer order. */
export async function loadForwardView(buyerTransactionId: string): Promise<ForwardView | null> {
  await tryConnectMongo();
  const { Transaction, Organization, Product } = await import("@/models");
  const tx = await Transaction.findById(buyerTransactionId).select("side transactionNumber productId productName").lean();
  if (!tx || tx.side !== "buyer") return null;

  const existing = await Transaction.findOne({ linkedTransactionId: tx._id, side: "supplier", deletedAt: null })
    .select("transactionNumber organizationId")
    .lean();
  let supplierOrder: ForwardView["supplierOrder"] = null;
  if (existing) {
    const org = await Organization.findById(existing.organizationId).select("legalName").lean();
    supplierOrder = { id: String(existing._id), transactionNumber: existing.transactionNumber, supplierName: org?.legalName ?? "" };
  }

  const suppliers = await Organization.find({ type: "supplier", status: "verified", deletedAt: null })
    .select("legalName country suppliedProductIds")
    .lean();
  const candidates = rankSuppliers(
    suppliers.map((s) => ({
      id: String(s._id),
      legalName: s.legalName,
      country: s.country,
      suppliedProductIds: (s.suppliedProductIds ?? []).map(String),
    })),
    tx.productId ? String(tx.productId) : undefined,
  );

  let productName = tx.productName ?? "";
  if (!productName && tx.productId) productName = (await Product.findById(tx.productId).select("name").lean())?.name ?? "";

  return {
    transactionId: String(tx._id),
    transactionNumber: tx.transactionNumber,
    productName,
    supplierOrder,
    candidates,
    matchingCount: candidates.filter((c) => c.suppliesProduct).length,
  };
}

/** Open buyer orders that have no supplier order yet: what the order desk still has to forward. */
export async function countOrdersToForward(): Promise<number> {
  await tryConnectMongo();
  const { Transaction } = await import("@/models");
  const open = await Transaction.find({ side: "buyer", status: { $ne: "cancelled" }, closedAt: null, deletedAt: null })
    .select("_id")
    .limit(1000)
    .lean();
  if (!open.length) return 0;
  const forwarded = await Transaction.distinct("linkedTransactionId", {
    side: "supplier",
    deletedAt: null,
    linkedTransactionId: { $in: open.map((t: { _id: Types.ObjectId }) => t._id) },
  });
  return open.length - forwarded.length;
}

export async function countVerifiedSuppliers(): Promise<number> {
  await tryConnectMongo();
  const { Organization } = await import("@/models");
  return Organization.countDocuments({ type: "supplier", status: "verified", deletedAt: null });
}
