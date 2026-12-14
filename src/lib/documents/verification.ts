import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { writeAuditEvent } from "@/lib/audit/log";

/**
 * Receipt is never verification. A document is RECEIVED when it arrives and stays so until a reviewer checks it against
 * its source: UNDER_REVIEW, then SOURCE_VERIFIED (with the source named) or REJECTED (with a reason).
 */
export const VERIFICATION_STATUSES = ["RECEIVED", "UNDER_REVIEW", "SOURCE_VERIFIED", "REJECTED", "EXPIRED", "SUPERSEDED"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export const SETTABLE: VerificationStatus[] = ["UNDER_REVIEW", "SOURCE_VERIFIED", "REJECTED"];

type StoredVerification = {
  status?: VerificationStatus;
  source?: string;
  issuer?: string;
  issueDate?: Date | string | null;
  expiryDate?: Date | string | null;
  verifiedByUserId?: unknown;
  verifiedAt?: Date | string | null;
  reason?: string;
};

export class VerificationError extends Error {
  constructor(message: string, public status = 422) {
    super(message);
  }
}

/** The status shown for a document: what a reviewer set, adjusted for a replaced document or one past its expiry date. */
export function effectiveStatus(doc: { workflowStatus?: string; verification?: StoredVerification | null }, now = new Date()): VerificationStatus {
  if (doc.workflowStatus === "superseded") return "SUPERSEDED";
  const v = doc.verification;
  const status = v?.status ?? "RECEIVED";
  if (status === "SOURCE_VERIFIED" && v?.expiryDate && new Date(v.expiryDate) < now) return "EXPIRED";
  return status;
}

function dateOrNull(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new VerificationError("A date is not valid.");
  return d;
}

export async function setDocumentVerification(input: {
  transactionId: string;
  documentId: string;
  actorUserId: string;
  status: VerificationStatus;
  source?: string;
  reason?: string;
  issuer?: string;
  issueDate?: string | null;
  expiryDate?: string | null;
}) {
  await tryConnectMongo();
  if (!SETTABLE.includes(input.status)) throw new VerificationError("The status must be UNDER_REVIEW, SOURCE_VERIFIED or REJECTED.");
  const source = (input.source ?? "").trim();
  const reason = (input.reason ?? "").trim();
  if (input.status === "SOURCE_VERIFIED" && source.length < 3) throw new VerificationError("Name the source that confirmed the document (for example: issuer confirmation received by email).");
  if (input.status === "REJECTED" && reason.length < 8) throw new VerificationError("A rejection needs a written reason (at least 8 characters).");
  const { Document, DocumentVersion } = await import("@/models");
  const doc = await Document.findOne({ _id: input.documentId, transactionId: input.transactionId, deletedAt: null });
  if (!doc) throw new VerificationError("Document not found.", 404);
  if (doc.workflowStatus === "superseded") throw new VerificationError("This document was replaced by a newer version.", 409);
  const version = doc.currentVersionId ? await DocumentVersion.findById(doc.currentVersionId).select("version checksum").lean() : null;
  const before = effectiveStatus(doc as never);
  const prev = (doc.get("verification") ?? {}) as StoredVerification;
  const next: StoredVerification = {
    status: input.status,
    source: input.status === "SOURCE_VERIFIED" ? source : prev.source,
    issuer: input.issuer?.trim() || prev.issuer,
    issueDate: input.issueDate !== undefined ? dateOrNull(input.issueDate) : prev.issueDate ?? null,
    expiryDate: input.expiryDate !== undefined ? dateOrNull(input.expiryDate) : prev.expiryDate ?? null,
    verifiedByUserId: new Types.ObjectId(input.actorUserId),
    verifiedAt: new Date(),
    reason: reason || undefined,
  };
  doc.set("verification", next);
  doc.markModified("verification");
  await doc.save();
  await writeAuditEvent({
    action: "document.verification_changed",
    targetType: "document",
    targetId: String(doc._id),
    actorUserId: input.actorUserId,
    organizationId: String(doc.organizationId),
    reason: reason || (input.status === "SOURCE_VERIFIED" ? source : undefined),
    before: { verificationStatus: before },
    after: { verificationStatus: input.status },
    metadata: {
      transactionId: input.transactionId,
      verificationStatus: input.status,
      documentType: doc.documentType,
      version: version?.version,
      sha256: version?.checksum,
      issuer: next.issuer,
      source: next.source,
      expiryDate: next.expiryDate ? new Date(next.expiryDate).toISOString() : undefined,
    },
  });
  return { documentId: String(doc._id), status: input.status };
}

/** One record per document of the order: type, version and hash, issuer and dates, who uploaded it, who verified it and how. */
export async function documentRecords(transactionId: string) {
  await tryConnectMongo();
  const { Document, DocumentVersion, User, Transaction } = await import("@/models");
  const tx = await Transaction.findById(transactionId).select("transactionNumber").lean();
  const docs = await Document.find({ transactionId, deletedAt: null }).sort({ createdAt: 1 }).lean();
  const versions = await DocumentVersion.find({ _id: { $in: docs.map((d) => d.currentVersionId).filter(Boolean) } }).select("version checksum uploadedBy createdAt").lean();
  const byVersion = new Map(versions.map((v) => [String(v._id), v]));
  const userIds = new Set<string>();
  for (const d of docs) {
    const v = d.currentVersionId ? byVersion.get(String(d.currentVersionId)) : null;
    if (v?.uploadedBy) userIds.add(String(v.uploadedBy));
    const ver = (d as { verification?: StoredVerification }).verification;
    if (ver?.verifiedByUserId) userIds.add(String(ver.verifiedByUserId));
  }
  const users = await User.find({ _id: { $in: [...userIds] } }).select("name").lean();
  const name = new Map(users.map((u) => [String(u._id), u.name as string]));
  return {
    masterTransactionId: tx?.transactionNumber ?? "",
    documents: docs.map((d) => {
      const v = d.currentVersionId ? byVersion.get(String(d.currentVersionId)) : null;
      const ver = ((d as { verification?: StoredVerification }).verification ?? {}) as StoredVerification;
      return {
        id: String(d._id),
        title: d.title,
        documentType: d.documentType ?? null,
        status: effectiveStatus(d as never),
        version: v?.version ?? null,
        sha256: v?.checksum ?? null,
        issuer: ver.issuer ?? null,
        issueDate: ver.issueDate ?? null,
        expiryDate: ver.expiryDate ?? null,
        uploadedBy: v?.uploadedBy ? name.get(String(v.uploadedBy)) ?? null : null,
        uploadedAt: v?.createdAt ?? d.createdAt,
        verifiedBy: ver.verifiedByUserId ? name.get(String(ver.verifiedByUserId)) ?? null : null,
        verifiedAt: ver.verifiedAt ?? null,
        verificationSource: ver.source ?? null,
        reason: ver.reason ?? null,
      };
    }),
  };
}
