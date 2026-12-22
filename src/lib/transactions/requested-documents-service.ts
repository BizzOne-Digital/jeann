import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { writeAuditEvent } from "@/lib/audit/log";
import type { RequestedDocumentStatus } from "@/models/RequestedDocument";

/**
 * The documents the buyer asks for are managed inside each transaction, by the people running it.
 * Whatever is requested from Finekarts is requested, in the same words, from its supplier (the linked
 * supplier order). Nothing is final: staff can add, change or remove any item at any time.
 */

export type RequestedDocumentView = {
  id: string;
  title: string;
  notes: string;
  requestedBy: "buyer" | "staff";
  status: RequestedDocumentStatus;
  /** The month of a monthly round (for example 2026-12); empty for the documents of the contract itself. */
  cycleLabel: string;
  createdAt: string;
  /** A file is attached. For the buyer this is true only after Finekarts released it. */
  hasFile: boolean;
  /** Staff only: the supplier has uploaded the file and it has not been released to the buyer yet. */
  supplierFileReady?: boolean;
};

export const REQUESTED_DOCUMENT_STATUS_LABEL: Record<RequestedDocumentStatus, string> = {
  requested: "Requested",
  received_from_supplier: "Received from the supplier",
  provided_to_buyer: "Provided to the buyer",
};

function view(d: {
  _id: unknown;
  title: string;
  notes?: string | null;
  requestedBy: "buyer" | "staff";
  status: RequestedDocumentStatus;
  cycleLabel?: string | null;
  createdAt?: Date | string;
  file?: unknown;
}): RequestedDocumentView {
  return {
    cycleLabel: d.cycleLabel ?? "",
    id: String(d._id),
    title: d.title,
    notes: d.notes ?? "",
    requestedBy: d.requestedBy,
    status: d.status,
    createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : "",
    hasFile: !!d.file,
  };
}

export async function listRequestedDocuments(transactionId: string, opts: { staff?: boolean } = {}): Promise<RequestedDocumentView[]> {
  await tryConnectMongo();
  const { RequestedDocument } = await import("@/models");
  const rows = await RequestedDocument.find({ transactionId: new Types.ObjectId(transactionId), deletedAt: null })
    .sort({ createdAt: 1 })
    .lean();
  const out = rows.map(view);
  if (opts.staff) {
    // The supplier's file is held back until staff have checked it (it must not show who the supplier is) and released it.
    const mirrorIds = rows.filter((r) => r.mirroredItemId && !r.file).map((r) => r.mirroredItemId);
    const withFile = new Set(
      (await RequestedDocument.find({ _id: { $in: mirrorIds }, file: { $exists: true }, deletedAt: null }).select("_id").lean()).map((m) => String(m._id)),
    );
    rows.forEach((r, i) => {
      if (r.mirroredItemId && !r.file && withFile.has(String(r.mirroredItemId))) out[i].supplierFileReady = true;
    });
  }
  return out;
}

async function linkedSupplierOrder(buyerTransactionId: Types.ObjectId) {
  const { Transaction } = await import("@/models");
  return Transaction.findOne({ linkedTransactionId: buyerTransactionId, side: "supplier", deletedAt: null })
    .select("_id organizationId")
    .lean();
}

/** Adds one requested document to a transaction. On a buyer order it is mirrored on the supplier order. */
export async function addRequestedDocument(input: {
  transaction: { _id: Types.ObjectId; organizationId: Types.ObjectId; side?: string };
  title: string;
  notes?: string;
  requestedBy: "buyer" | "staff";
  userId: string;
  cycleLabel?: string;
}): Promise<RequestedDocumentView> {
  await tryConnectMongo();
  const { RequestedDocument } = await import("@/models");
  const side = input.transaction.side === "supplier" ? "supplier" : "buyer";
  const item = await RequestedDocument.create({
    transactionId: input.transaction._id,
    organizationId: input.transaction.organizationId,
    side,
    title: input.title,
    notes: input.notes || undefined,
    cycleLabel: input.cycleLabel || undefined,
    requestedBy: input.requestedBy,
    requestedByUserId: new Types.ObjectId(input.userId),
    status: "requested",
  });

  if (side === "buyer") {
    const supplierOrder = await linkedSupplierOrder(input.transaction._id);
    if (supplierOrder) {
      const mirror = await RequestedDocument.create({
        transactionId: supplierOrder._id,
        organizationId: supplierOrder.organizationId,
        side: "supplier",
        title: input.title,
        notes: input.notes || undefined,
        requestedBy: "staff",
        requestedByUserId: new Types.ObjectId(input.userId),
        status: "requested",
        cycleLabel: input.cycleLabel || undefined,
        mirroredItemId: item._id,
      });
      item.mirroredItemId = mirror._id;
      await item.save();
    }
  }

  await writeAuditEvent({
    action: "requested_document.added",
    targetType: "transaction",
    targetId: String(input.transaction._id),
    actorUserId: input.userId,
    organizationId: String(input.transaction.organizationId),
    metadata: { title: input.title, requestedBy: input.requestedBy },
  });
  return view(item);
}

/** Staff change anything about an item at any time. The mirrored supplier item follows the title and notes. */
export async function updateRequestedDocument(input: {
  transactionId: string;
  itemId: string;
  patch: { title?: string; notes?: string; status?: RequestedDocumentStatus };
  userId: string;
}): Promise<RequestedDocumentView | null> {
  await tryConnectMongo();
  const { RequestedDocument } = await import("@/models");
  const item = await RequestedDocument.findOne({
    _id: input.itemId,
    transactionId: new Types.ObjectId(input.transactionId),
    deletedAt: null,
  });
  if (!item) return null;

  if (input.patch.title !== undefined) item.title = input.patch.title;
  if (input.patch.notes !== undefined) item.notes = input.patch.notes || undefined;
  if (input.patch.status !== undefined) item.status = input.patch.status;
  await item.save();

  if (item.mirroredItemId) {
    const mirrorPatch: Record<string, unknown> = {};
    if (input.patch.title !== undefined) mirrorPatch.title = item.title;
    if (input.patch.notes !== undefined) mirrorPatch.notes = item.notes;
    // The supplier side only needs to know whether Finekarts has received it.
    if (input.patch.status !== undefined) {
      mirrorPatch.status = input.patch.status === "requested" ? "requested" : "received_from_supplier";
    }
    if (Object.keys(mirrorPatch).length) {
      await RequestedDocument.updateOne({ _id: item.mirroredItemId, deletedAt: null }, { $set: mirrorPatch });
    }
  }

  await writeAuditEvent({
    action: "requested_document.updated",
    targetType: "transaction",
    targetId: input.transactionId,
    actorUserId: input.userId,
    metadata: { itemId: input.itemId, ...input.patch },
  });
  return view(item);
}

export async function removeRequestedDocument(input: {
  transactionId: string;
  itemId: string;
  userId: string;
  /** Only the buyer's own item that is still just requested may be withdrawn by the buyer. */
  onlyIfBuyerOwnAndRequested?: boolean;
}): Promise<boolean> {
  await tryConnectMongo();
  const { RequestedDocument } = await import("@/models");
  const filter: Record<string, unknown> = {
    _id: input.itemId,
    transactionId: new Types.ObjectId(input.transactionId),
    deletedAt: null,
  };
  if (input.onlyIfBuyerOwnAndRequested) {
    filter.requestedBy = "buyer";
    filter.status = "requested";
  }
  const item = await RequestedDocument.findOne(filter);
  if (!item) return false;
  const now = new Date();
  item.deletedAt = now;
  await item.save();
  if (item.mirroredItemId) {
    await RequestedDocument.updateOne({ _id: item.mirroredItemId }, { $set: { deletedAt: now } });
  }
  await writeAuditEvent({
    action: "requested_document.removed",
    targetType: "transaction",
    targetId: input.transactionId,
    actorUserId: input.userId,
    metadata: { itemId: input.itemId, title: item.title },
  });
  return true;
}

/** The month after the latest monthly round of a transaction (or the month after today when there is none), as YYYY-MM. */
export function nextCycleLabel(existing: string[], today = new Date()): string {
  const latest = [...existing].filter((l) => /^\d{4}-(0[1-9]|1[0-2])$/.test(l)).sort().pop();
  const [y, m] = latest
    ? latest.split("-").map(Number)
    : [today.getUTCFullYear(), today.getUTCMonth() + 1];
  const next = new Date(Date.UTC(y, m, 1));
  return next.getUTCFullYear() + "-" + String(next.getUTCMonth() + 1).padStart(2, "0");
}

/**
 * The documents process repeats every month; the contract is filled in once (client, 2026-11-28). Starting a monthly
 * round asks for the same documents again for that month, so each month has its own list and nothing is mixed up.
 * The documents of the contract itself (the items without a month) are the model for every round.
 */
export async function startMonthlyCycle(input: {
  transaction: { _id: Types.ObjectId; organizationId: Types.ObjectId; side?: string };
  cycleLabel: string;
  userId: string;
}): Promise<{ created: number } | { error: "exists" | "nothing_to_repeat" }> {
  await tryConnectMongo();
  const { RequestedDocument } = await import("@/models");
  const base = await RequestedDocument.find({
    transactionId: input.transaction._id,
    deletedAt: null,
    $or: [{ cycleLabel: { $exists: false } }, { cycleLabel: null }, { cycleLabel: "" }],
  })
    .sort({ createdAt: 1 })
    .lean();
  if (base.length === 0) return { error: "nothing_to_repeat" };
  const already = await RequestedDocument.exists({
    transactionId: input.transaction._id,
    deletedAt: null,
    cycleLabel: input.cycleLabel,
  });
  if (already) return { error: "exists" };
  let created = 0;
  for (const b of base) {
    await addRequestedDocument({
      transaction: input.transaction,
      title: b.title,
      notes: b.notes ?? undefined,
      requestedBy: "staff",
      userId: input.userId,
      cycleLabel: input.cycleLabel,
    });
    created += 1;
  }
  await writeAuditEvent({
    action: "requested_document.cycle_started",
    targetType: "transaction",
    targetId: String(input.transaction._id),
    actorUserId: input.userId,
    metadata: { cycleLabel: input.cycleLabel, created },
  });
  return { created };
}

/** When the supplier order is opened, everything the buyer already requested is requested from the supplier too. */
export async function copyRequestedDocumentsToSupplierOrder(input: {
  buyerTransactionId: Types.ObjectId;
  supplierTransactionId: Types.ObjectId;
  supplierOrganizationId: Types.ObjectId;
  userId: string;
}): Promise<number> {
  await tryConnectMongo();
  const { RequestedDocument } = await import("@/models");
  const items = await RequestedDocument.find({ transactionId: input.buyerTransactionId, deletedAt: null, mirroredItemId: null });
  let copied = 0;
  for (const item of items) {
    const mirror = await RequestedDocument.create({
      transactionId: input.supplierTransactionId,
      organizationId: input.supplierOrganizationId,
      side: "supplier",
      title: item.title,
      notes: item.notes,
      cycleLabel: item.cycleLabel || undefined,
      requestedBy: "staff",
      requestedByUserId: new Types.ObjectId(input.userId),
      status: item.status === "requested" ? "requested" : "received_from_supplier",
      mirroredItemId: item._id,
    });
    item.mirroredItemId = mirror._id;
    await item.save();
    copied += 1;
  }
  return copied;
}

export class RequestedFileError extends Error {
  constructor(message: string, public status = 422) {
    super(message);
  }
}

export const REQUESTED_FILE_MAX_BYTES = 15 * 1024 * 1024;

/**
 * Attaches a file to a requested document. A supplier (or staff for the supplier) uploads on the supplier item; the buyer's item
 * is told the document has been received but does NOT get the file. Staff attaching to a buyer item gives it to the buyer at once.
 */
export async function attachRequestedDocumentFile(input: {
  transactionId: string;
  itemId: string;
  buffer: Buffer;
  mimeType: string;
  userId: string;
  actor: "supplier" | "staff";
}): Promise<RequestedDocumentView> {
  await tryConnectMongo();
  const { RequestedDocument, Transaction } = await import("@/models");
  const { getStorageProvider } = await import("@/lib/storage");
  const { checksumBuffer } = await import("@/lib/files/kyb-upload");
  const { nanoid } = await import("nanoid");
  const item = await RequestedDocument.findOne({ _id: input.itemId, transactionId: new Types.ObjectId(input.transactionId), deletedAt: null });
  if (!item) throw new RequestedFileError("Not found.", 404);
  const tx = await Transaction.findById(input.transactionId).select("transactionNumber").lean();

  const key = `trade/requested/${input.transactionId}/${String(item._id)}/${nanoid(16)}`;
  await getStorageProvider().putPrivate({ key, body: input.buffer, mimeType: input.mimeType });
  item.file = { storageKey: key, mimeType: input.mimeType, size: input.buffer.length, checksum: checksumBuffer(input.buffer), uploadedAt: new Date(), uploadedByUserId: new Types.ObjectId(input.userId) };
  if (item.side === "supplier") item.status = "received_from_supplier";
  else item.status = "provided_to_buyer";
  await item.save();

  if (item.side === "supplier" && item.mirroredItemId) {
    await RequestedDocument.updateOne({ _id: item.mirroredItemId, status: "requested" }, { $set: { status: "received_from_supplier" } });
  }
  await writeAuditEvent({
    action: "requested_document.file_uploaded",
    targetType: "transaction",
    targetId: input.transactionId,
    actorUserId: input.userId,
    metadata: { itemId: input.itemId, title: item.title, side: item.side, actor: input.actor, checksum: item.file.checksum },
  });
  if (item.side === "supplier") {
    const { notifyAdmins } = await import("@/lib/notifications/service");
    await notifyAdmins({
      type: "requested_document_received",
      title: `Order ${tx?.transactionNumber ?? ""}: the supplier uploaded "${item.title}"`,
      body: "Check that the file does not show the supplier's identity, then release it to the buyer.",
      href: `/workspace/transactions/${input.transactionId}`,
    });
  } else {
    await notifyBuyerOfDocument(item, tx?.transactionNumber);
  }
  return view(item);
}

async function notifyBuyerOfDocument(item: { organizationId: Types.ObjectId; transactionId: Types.ObjectId; title: string }, orderNumber?: string) {
  const { OrganizationMembership, User } = await import("@/models");
  const { notifyUser } = await import("@/lib/notifications/service");
  const members = await OrganizationMembership.find({ organizationId: item.organizationId, status: "active", deletedAt: null }).select("userId").lean();
  const users = await User.find({ _id: { $in: members.map((m) => m.userId) }, deletedAt: null, status: "active" }).lean();
  for (const u of users) {
    await notifyUser({
      userId: u._id,
      organizationId: item.organizationId,
      type: "requested_document_provided",
      title: `Order ${orderNumber ?? ""}: "${item.title}" is ready to download`,
      body: "Finekarts has added the document you requested.",
      href: `/portal/buyer/transactions/${String(item.transactionId)}`,
      email: { to: u.email, subject: `A document you requested is ready (order ${orderNumber ?? ""})`, text: `Finekarts has added "${item.title}" to your order ${orderNumber ?? ""}. Sign in to your portal to download it.\n\nFinekarts Trade Desk` },
    });
  }
}

/** Staff release the supplier's file to the buyer's item, under the buyer's own transaction. The supplier is never named. */
export async function releaseRequestedDocumentToBuyer(input: { transactionId: string; itemId: string; userId: string }): Promise<RequestedDocumentView> {
  await tryConnectMongo();
  const { RequestedDocument, Transaction } = await import("@/models");
  const item = await RequestedDocument.findOne({ _id: input.itemId, transactionId: new Types.ObjectId(input.transactionId), side: "buyer", deletedAt: null });
  if (!item) throw new RequestedFileError("Not found.", 404);
  const mirror = item.mirroredItemId ? await RequestedDocument.findOne({ _id: item.mirroredItemId, deletedAt: null }).lean() : null;
  if (!mirror?.file) throw new RequestedFileError("The supplier has not uploaded a file for this document yet.", 409);
  item.file = mirror.file;
  item.status = "provided_to_buyer";
  await item.save();
  await RequestedDocument.updateOne({ _id: mirror._id }, { $set: { status: "received_from_supplier" } });
  const tx = await Transaction.findById(input.transactionId).select("transactionNumber").lean();
  await writeAuditEvent({
    action: "requested_document.released_to_buyer",
    targetType: "transaction",
    targetId: input.transactionId,
    actorUserId: input.userId,
    metadata: { itemId: input.itemId, title: item.title, checksum: mirror.file.checksum },
  });
  await notifyBuyerOfDocument(item, tx?.transactionNumber);
  return view(item);
}
